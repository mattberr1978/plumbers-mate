import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { bookings, customers, enquiries, optOuts, properties, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { createCustomer, customerForEnquiry } from '@/server/customers';
import { listInbox } from '@/server/inbox';
import { listJobs } from '@/server/jobs';
import { weeklyMetrics } from '@/server/metrics';
import { bookedTimes, createManualJob } from '@/server/new-job';
import { insertEngineer } from '../helpers';

const WED = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string });
const all = async <T>(fn: (tx: Parameters<Parameters<typeof withTenant>[2]>[0]) => Promise<T>) => withTenant(db, eng.id, fn);
beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { bookIt: true, paperwork: true } } });
});

async function regular() {
  return createCustomer(db, eng, { firstName: 'Sam', surname: 'Patel', phone: '07700 900961', billingAddress: '12 Burnt Ash Hill', billingTown: 'London', billingPostcode: 'SE12 8AA' }, { property: { address: '', sameAsCustomer: true } });
}

describe('add a job yourself', () => {
  it('regular customer → their property → Service → tomorrow 9am: booked, on the Jobs tab, no text by default', async () => {
    const c = await regular();
    const [prop] = await all((tx) => tx.select().from(properties));
    const { enquiry, booking } = await createManualJob(db, p, eng, { customerId: c.id, where: prop.id, kind: 'service', when: { date: '2026-12-03', slot: 'exact', time: '09:00' }, contact: 'phone' }, WED);
    expect(enquiry).toMatchObject({ source: 'manual', jobType: 'service_cert', status: 'booked', customerName: 'Sam Patel', customerPhone: '+447700900961', phoneKind: 'mobile', address: '12 Burnt Ash Hill', postcode: 'SE12 8AA', contactVia: 'phone', customerId: c.id, summary: 'Boiler service' });
    expect(booking).toMatchObject({ bookedDate: '2026-12-03', slot: 'exact', exactTime: '09:00', status: 'booked' });
    expect(booking!.endAt).toEqual(new Date('2026-12-03T10:00:00Z'));
    expect(await texts()).toHaveLength(0);
    const days = await listJobs(db, eng, WED);
    expect(days[0].jobs[0]).toMatchObject({ name: 'Sam Patel', enquiryId: enquiry.id });
    expect((await customerForEnquiry(db, eng.id, enquiry.id))?.id).toBe(c.id);
    expect((await listInbox(db, eng.id, WED)).map((r) => r.id)).not.toContain(enquiry.id);
  });

  it('"Not booked yet" goes in the inbox to sort later, with no booking and no text', async () => {
    const c = await regular();
    const { enquiry, booking } = await createManualJob(db, p, eng, { customerId: c.id, where: 'same', kind: 'breakdown', when: null, contact: 'whatsapp', notes: 'Boiler keeps cutting out' }, WED);
    expect(booking).toBeNull();
    expect(enquiry).toMatchObject({ status: 'open', jobType: 'no_heat', transcript: 'Boiler keeps cutting out' });
    expect((await listInbox(db, eng.id, WED)).map((r) => r.id)).toContain(enquiry.id);
    expect(await all((tx) => tx.select().from(bookings))).toHaveLength(0);
    expect(await texts()).toHaveLength(0);
  });

  it('a new customer is saved with their address as the property, and Recommended feeds "how did you hear"', async () => {
    const { enquiry } = await createManualJob(db, p, eng, {
      newCustomer: { firstName: 'Ruth', surname: 'Okafor', phone: '07700 900962' }, address: { line1: '4 Manor Lane', town: 'London', postcode: 'se13 5qw' }, where: 'same',
      kind: 'quote', when: { date: '2026-12-03', slot: 'exact', time: '10:00' }, contact: 'recommended',
    }, WED);
    const [c] = await all((tx) => tx.select().from(customers));
    expect(c).toMatchObject({ name: 'Ruth Okafor', phone: '+447700900962', billingAddress: '4 Manor Lane', billingPostcode: 'SE13 5QW' });
    const props = await all((tx) => tx.select().from(properties));
    expect(props).toHaveLength(1);
    expect(props[0]).toMatchObject({ customerId: c.id, address: '4 Manor Lane' });
    expect(enquiry).toMatchObject({ customerId: c.id, heardAbout: 'recommendation', jobType: 'install', postcode: 'SE13 5QW' });
    // A quote is a look round: an hour, not the install's five.
    const [b] = await all((tx) => tx.select().from(bookings));
    expect(b.endAt).toEqual(new Date('2026-12-03T11:00:00Z'));
  });

  it('a new customer can have the job somewhere else', async () => {
    await createManualJob(db, p, eng, {
      newCustomer: { firstName: 'Ruth', phone: '' }, address: { line1: '4 Manor Lane', postcode: 'SE13 5QW' }, where: 'new', jobAddress: { line1: 'Flat 2, 9 Lee High Road', postcode: 'SE13 5PH' },
      kind: 'landlord', when: null, contact: null,
    }, WED);
    const props = await all((tx) => tx.select().from(properties));
    expect(props.map((x) => x.address)).toEqual(['Flat 2, 9 Lee High Road']);
  });

  it('"Text them a confirmation" sends the normal booking text – never to opted-out numbers', async () => {
    const c = await regular();
    await createManualJob(db, p, eng, { customerId: c.id, where: 'same', kind: 'service', when: { date: '2026-12-03', slot: 'morning' }, contact: null, textThem: true }, WED);
    const t = await texts();
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ to: '+447700900961' });
    expect(t[0].body).toContain("you're booked for Thu 3 Dec morning");

    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900961' }));
    await createManualJob(db, p, eng, { customerId: c.id, where: 'same', kind: 'service', when: { date: '2026-12-04', slot: 'morning' }, contact: null, textThem: true }, WED);
    expect(await texts()).toHaveLength(1);
  });

  it('checks everything before saving anything', async () => {
    await expect(createManualJob(db, p, eng, { newCustomer: { firstName: '' }, where: 'same', kind: 'service', when: null, contact: null }, WED)).rejects.toThrow('Add their name');
    await expect(createManualJob(db, p, eng, { newCustomer: { firstName: 'Ruth' }, where: 'same', kind: 'nope' as never, when: null, contact: null }, WED)).rejects.toThrow('Pick what the job is');
    await expect(createManualJob(db, p, eng, { newCustomer: { firstName: 'Ruth' }, where: 'same', kind: 'service', when: { date: '2026-12-01', slot: 'morning' }, contact: null }, WED)).rejects.toThrow();
    expect(await all((tx) => tx.select().from(customers))).toHaveLength(0);
    expect(await all((tx) => tx.select().from(enquiries))).toHaveLength(0);
  });

  it('is never counted as a missed call caught', async () => {
    const c = await regular();
    await createManualJob(db, p, eng, { customerId: c.id, where: 'same', kind: 'service', when: null, contact: 'phone' }, WED);
    const m = await weeklyMetrics(db, eng.id, new Date('2026-12-01T00:00:00Z'), new Date('2026-12-08T00:00:00Z'));
    expect(m.callsCaptured).toBe(0);
    expect(m.bySource.manual).toBe(1);
    expect(m.bySource.missed_call).toBe(0);
  });

  it('works without customers switched on: name and mobile go on the job only', async () => {
    const off = await insertEngineer(db, { settings: { features: { bookIt: true, paperwork: false } } });
    const { enquiry } = await createManualJob(db, p, off, { newCustomer: { firstName: 'Ruth', surname: 'Okafor', phone: '07700 900962' }, address: { line1: '4 Manor Lane', postcode: 'SE13 5QW' }, where: 'same', kind: 'service', when: null, contact: null }, WED);
    expect(enquiry).toMatchObject({ customerName: 'Ruth Okafor', customerId: null, address: '4 Manor Lane' });
    expect(await withTenant(db, off.id, (tx) => tx.select().from(customers))).toHaveLength(0);
  });

  it('lists booked times for the clash warnings', async () => {
    const c = await regular();
    await createManualJob(db, p, eng, { customerId: c.id, where: 'same', kind: 'service', when: { date: '2026-12-03', slot: 'exact', time: '09:00' }, contact: null }, WED);
    expect(await bookedTimes(db, eng, WED)).toEqual([{ date: '2026-12-03', from: 540, to: 600, name: 'Sam Patel' }]);
  });
});
