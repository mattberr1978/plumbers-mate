import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { bookings, customers, enquiries, properties, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { createCustomer, customerForEnquiry } from '@/server/customers';
import { bookWithCustomer, bookingWho } from '@/server/book-customer';
import { urgencyOf } from '@/domain/jobs';
import { insertEngineer } from '../helpers';

const WED = fixedClock('2026-12-02T10:00:00Z');
const TOMORROW = { date: '2026-12-03', slot: 'morning' as const };
let db: Db; let p: Providers; let eng: Engineer;
const all = async <T>(fn: (tx: Parameters<Parameters<typeof withTenant>[2]>[0]) => Promise<T>) => withTenant(db, eng.id, fn);

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { bookIt: true, paperwork: true } } });
});

async function call(over: Partial<typeof enquiries.$inferInsert> = {}) {
  const [e] = await all((tx) => tx.insert(enquiries).values({
    engineerId: eng.id, source: 'missed_call', jobType: 'service_cert', urgency: urgencyOf('service_cert'),
    customerName: 'Sam Patel', customerPhone: '+447700900961', phoneKind: 'mobile', address: '12 Burnt Ash Hill', postcode: 'SE12 8AA',
    installToken: `bc-${Math.random()}`, createdAt: WED.now(), updatedAt: WED.now(), ...over,
  }).returning());
  return e;
}

describe('Book it: "Text them the booking" switch (AP7)', () => {
  const texts = async () => (await db.select().from(simOutbox)).map((r) => (r.payload as { body: string }).body).filter((b) => /booked for/.test(b));
  it('texts the customer by default, as before', async () => {
    const e = await call();
    await bookWithCustomer(db, p, eng, e.id, TOMORROW, { kind: 'skip' }, WED);
    expect(await texts()).toHaveLength(1);
  });
  it('switched off: books it without a text', async () => {
    const e = await call();
    const b = await bookWithCustomer(db, p, eng, e.id, TOMORROW, { kind: 'skip' }, WED, { text: false });
    expect(b).toMatchObject({ bookedDate: '2026-12-03', status: 'booked' });
    expect(await texts()).toHaveLength(0);
  });
});

describe('Book it saves the customer too', () => {
  it('a new caller: the boxes are filled from the call, and booking saves them with their address as a property', async () => {
    const e = await call();
    const who = await bookingWho(db, eng, e.id);
    expect(who.saved).toBeNull();
    expect(who.match).toBeNull();
    expect(who.prefill).toMatchObject({ firstName: 'Sam', surname: 'Patel', line1: '12 Burnt Ash Hill', postcode: 'SE12 8AA' });

    const b = await bookWithCustomer(db, p, eng, e.id, TOMORROW, { kind: 'new', firstName: 'Sam', surname: 'Patel', phone: '07700 900961', address: { line1: '12 Burnt Ash Hill', line2: '', town: 'London', postcode: 'se12 8aa' } }, WED);
    expect(b).toMatchObject({ bookedDate: '2026-12-03', status: 'booked' });
    const c = await customerForEnquiry(db, eng.id, e.id);
    expect(c).toMatchObject({ name: 'Sam Patel', phone: '+447700900961', billingAddress: '12 Burnt Ash Hill', billingTown: 'London', billingPostcode: 'SE12 8AA' });
    expect(await all((tx) => tx.select().from(properties))).toMatchObject([{ customerId: c!.id, address: '12 Burnt Ash Hill', postcode: 'SE12 8AA' }]);
    expect((await bookingWho(db, eng, e.id)).saved?.id).toBe(c!.id);
  });

  it('a caller with no name or address on the call: Gary types them in and the job picks them up', async () => {
    const e = await call({ customerName: null, address: null, postcode: null });
    await bookWithCustomer(db, p, eng, e.id, TOMORROW, { kind: 'new', firstName: 'Jo', surname: 'Bloggs', phone: '07700 900961', address: { line1: '4 Lee Road', line2: '', town: 'London', postcode: 'SE3 9RT' } }, WED);
    const [row] = await all((tx) => tx.select().from(enquiries));
    expect(row).toMatchObject({ customerName: 'Jo Bloggs', address: '4 Lee Road', postcode: 'SE3 9RT', status: 'booked' });
  });

  it('a saved customer with the same number is offered first, and picking them links the job without a duplicate', async () => {
    const c = await createCustomer(db, eng, { firstName: 'Sam', surname: 'Patel', phone: '07700 900961', billingAddress: '12 Burnt Ash Hill', billingPostcode: 'SE12 8AA' });
    const e = await call({ address: '9 Other Street', postcode: 'SE12 0AB' });
    expect((await bookingWho(db, eng, e.id)).match?.id).toBe(c.id);
    await bookWithCustomer(db, p, eng, e.id, TOMORROW, { kind: 'use', customerId: c.id }, WED);
    expect(await all((tx) => tx.select().from(customers))).toHaveLength(1);
    expect((await customerForEnquiry(db, eng.id, e.id))?.id).toBe(c.id);
    // A landlord's job can be at another of their properties: the call's address stays.
    const [row] = await all((tx) => tx.select().from(enquiries));
    expect(row).toMatchObject({ customerId: c.id, address: '9 Other Street', postcode: 'SE12 0AB' });
  });

  it('Book it tapped twice at once saves the customer only once', async () => {
    const e = await call();
    const who = { kind: 'new' as const, firstName: 'Sam', surname: 'Patel', phone: '07700 900961', address: { line1: '12 Burnt Ash Hill', line2: '', town: 'London', postcode: 'SE12 8AA' } };
    await Promise.allSettled([
      bookWithCustomer(db, p, eng, e.id, TOMORROW, who, WED),
      bookWithCustomer(db, p, eng, e.id, TOMORROW, who, WED),
    ]);
    const saved = await all((tx) => tx.select().from(customers));
    expect(saved).toHaveLength(1);
    expect(await all((tx) => tx.select().from(properties))).toHaveLength(1);
    const [row] = await all((tx) => tx.select().from(enquiries));
    expect(row.customerId).toBe(saved[0].id);
  });

  it('a bad date saves nothing – no half-saved customer', async () => {
    const e = await call();
    await expect(bookWithCustomer(db, p, eng, e.id, { date: '2026-11-01', slot: 'morning' }, { kind: 'new', firstName: 'Sam' }, WED)).rejects.toThrow();
    expect(await all((tx) => tx.select().from(customers))).toHaveLength(0);
    expect(await all((tx) => tx.select().from(bookings))).toHaveLength(0);
  });

  it('"save" with no first name asks for one; "don’t save them" just books', async () => {
    const e = await call({ customerName: null });
    await expect(bookWithCustomer(db, p, eng, e.id, TOMORROW, { kind: 'new', firstName: ' ' }, WED)).rejects.toThrow(/first name/);
    await bookWithCustomer(db, p, eng, e.id, TOMORROW, { kind: 'skip' }, WED);
    expect(await all((tx) => tx.select().from(customers))).toHaveLength(0);
    expect(await all((tx) => tx.select().from(bookings))).toHaveLength(1);
  });

  it('with customers switched off nothing is asked and booking works as before', async () => {
    eng = await insertEngineer(db, { settings: { features: { bookIt: true, paperwork: false } } });
    const e = await call();
    expect(await bookingWho(db, eng, e.id)).toEqual({ saved: null, match: null, prefill: null });
    await bookWithCustomer(db, p, eng, e.id, TOMORROW, { kind: 'new', firstName: 'Sam' }, WED);
    expect(await all((tx) => tx.select().from(bookings))).toHaveLength(1);
  });
});
