import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { bookings, enquiries, simOutbox, type Engineer, type Property } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import { activeBooking, bookEnquiry, cancelBooking } from '@/server/bookings';
import { addProperty, createCustomer } from '@/server/customers';
import { listJobs } from '@/server/jobs';
import { visitChoices } from '@/server/visit';
import { roundDay } from '@/server/round-day';
import { oneDayView } from '@/server/day-jobs';
import { insertEngineer } from '../helpers';

const WED = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
let flats: Property[]; let enquiryId: string; let customerId: string;

const texts = async () => (await db.select().from(simOutbox)).map((r) => (r.payload as { body: string }).body);
const make = (landlordVisits: boolean) => insertEngineer(db, { settings: { features: { bookIt: true, landlordVisits } } });

async function landlordJob(owner: Engineer) {
  const c = await createCustomer(db, owner, { kind: 'landlord', firstName: 'Lena', surname: 'Landlord', phone: '07700 900321', billingAddress: '1 High St', billingPostcode: 'SE12 8AA' });
  const out: Property[] = [];
  for (const n of [1, 2, 3, 4]) out.push(await addProperty(db, owner, c.id, { address: `Flat ${n}, 4 Elm Road`, postcode: 'SE12 9XX', rented: true }));
  const [e] = await withTenant(db, owner.id, (tx) => tx.insert(enquiries).values({
    engineerId: owner.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: '+447700900321', customerName: 'Lena Landlord',
    jobType: 'service_cert', installToken: `c7-${Math.random()}`, customerId: c.id, address: 'Flat 1, 4 Elm Road', postcode: 'SE12 9XX',
  }).returning());
  return { c, out, e };
}

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await make(true);
  const j = await landlordJob(eng);
  flats = j.out; enquiryId = j.e.id; customerId = j.c.id;
});

it('is registered as a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.landlordVisits).toMatchObject({ demo: true, live: false });
});

describe('several properties, one visit – on', () => {
  it('offers the landlord’s other properties (not the job’s own address)', async () => {
    const list = await visitChoices(db, eng, enquiryId);
    expect(list.map((x) => x.address)).toEqual(['Flat 2, 4 Elm Road', 'Flat 3, 4 Elm Road', 'Flat 4, 4 Elm Road']);
  });

  it('books four flats as one visit, 45 min each, with one text listing them all', async () => {
    const b = await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'exact', time: '09:00', extraPropertyIds: [flats[1].id, flats[2].id, flats[3].id] }, WED);
    expect(b.extraProperties.map((x) => x.address)).toEqual(['Flat 2, 4 Elm Road', 'Flat 3, 4 Elm Road', 'Flat 4, 4 Elm Road']);
    expect((b.endAt.getTime() - b.startAt.getTime()) / 60000).toBe(180);
    const t = await texts();
    expect(t).toHaveLength(1);
    expect(t[0]).toContain('4 properties: Flat 1, 4 Elm Road, SE12 9XX; Flat 2, 4 Elm Road, SE12 9XX; Flat 3, 4 Elm Road, SE12 9XX; Flat 4, 4 Elm Road, SE12 9XX');
    expect(await withTenant(db, eng.id, (tx) => tx.select().from(bookings))).toHaveLength(1);
  });

  it('a slot too short for the visit is refused with a plain message; a slot that fits books', async () => {
    const more: Property[] = [];
    for (const n of [5, 6, 7, 8, 9, 10]) more.push(await addProperty(db, eng, customerId, { address: `Flat ${n}, 4 Elm Road`, postcode: 'SE12 9XX', rented: true }));
    const ten = [...flats.slice(1), ...more].map((f) => f.id);
    await expect(bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'morning', extraPropertyIds: ten }, WED))
      .rejects.toThrow('That’s about 7½ hours – pick All day or a start time');
    expect(await texts()).toHaveLength(0);
    expect(await activeBooking(db, eng.id, enquiryId)).toBeNull();
    const b = await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'allday', extraPropertyIds: ten }, WED);
    expect(b.extraProperties).toHaveLength(9);
    const m = await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'morning', extraPropertyIds: [flats[1].id, flats[2].id, flats[3].id] }, WED);
    expect(m.slot).toBe('morning');
  });

  it('the diary and the day page say "4 properties"', async () => {
    await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'morning', extraPropertyIds: [flats[1].id, flats[2].id, flats[3].id] }, WED);
    const [day] = await listJobs(db, eng, WED);
    expect(day.jobs[0].many).toBe('4 properties');
    const stops = (await roundDay(db, p, eng, '2026-12-03', WED)).stops;
    expect(stops[0].many).toBe('4 properties');
  });

  it('the one-list day page (oneDay) says "4 properties" too', async () => {
    const both = await insertEngineer(db, { settings: { features: { bookIt: true, landlordVisits: true, oneDay: true } } });
    const j = await landlordJob(both);
    await bookEnquiry(db, p, both, j.e.id, { date: '2026-12-03', slot: 'morning', extraPropertyIds: [j.out[1].id, j.out[2].id, j.out[3].id] }, WED);
    const view = await oneDayView(db, p, both, '2026-12-03', WED);
    expect(view.jobs[0].sub).toMatch(/^4 properties · /);
  });

  it('one property books exactly as before', async () => {
    const b = await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'exact', time: '09:00', extraPropertyIds: [] }, WED);
    expect(b.extraProperties).toEqual([]);
    expect((b.endAt.getTime() - b.startAt.getTime()) / 60000).toBe(60);
    expect((await texts())[0]).not.toContain('properties');
    const [day] = await listJobs(db, eng, WED);
    expect(day.jobs[0].many).toBeNull();
  });

  it('changing the visit moves all of them; leaving the list out keeps it', async () => {
    await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'exact', time: '09:00', extraPropertyIds: [flats[1].id] }, WED);
    const moved = await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-04', slot: 'exact', time: '10:00' }, WED);
    expect(moved.extraProperties).toHaveLength(1);
    expect((moved.endAt.getTime() - moved.startAt.getTime()) / 60000).toBe(90);
    const fewer = await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-04', slot: 'exact', time: '10:00', extraPropertyIds: [] }, WED);
    expect(fewer.extraProperties).toEqual([]);
  });

  it('cancelling cancels the whole visit', async () => {
    await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'morning', extraPropertyIds: [flats[1].id, flats[2].id] }, WED);
    await cancelBooking(db, p, eng, enquiryId, WED);
    expect(await activeBooking(db, eng.id, enquiryId)).toBeNull();
    expect(await listJobs(db, eng, WED)).toEqual([]);
  });

  it('no more than 10 properties on one visit', async () => {
    const more: string[] = [];
    for (let n = 5; n <= 11; n++) more.push((await addProperty(db, eng, customerId, { address: `Flat ${n}, 4 Elm Road`, postcode: 'SE12 9XX' })).id);
    const ids = [...flats.slice(1).map((f) => f.id), ...more];
    expect(ids).toHaveLength(10);
    await expect(bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'morning', extraPropertyIds: ids }, WED)).rejects.toThrow('Up to 10 properties on one visit');
    expect(await activeBooking(db, eng.id, enquiryId)).toBeNull();
    const nine = await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'allday', extraPropertyIds: ids.slice(0, 9) }, WED);
    expect(nine.extraProperties).toHaveLength(9);
  });

  it('only the landlord’s own properties can be added', async () => {
    const other = await createCustomer(db, eng, { firstName: 'Sam', surname: 'Other' });
    const theirs = await addProperty(db, eng, other.id, { address: '9 Oak Way', postcode: 'SE3 0AA' });
    await expect(bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'morning', extraPropertyIds: [theirs.id] }, WED)).rejects.toThrow('Property not found');
    await expect(bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'morning', extraPropertyIds: ['not-a-uuid'] }, WED)).rejects.toThrow('Property not found');
  });

  it('repeated ticks count once', async () => {
    const b = await bookEnquiry(db, p, eng, enquiryId, { date: '2026-12-03', slot: 'morning', extraPropertyIds: [flats[1].id, flats[1].id] }, WED);
    expect(b.extraProperties).toHaveLength(1);
  });
});

describe('several properties, one visit – off', () => {
  it('offers nothing and books exactly as before, ignoring any properties sent', async () => {
    db = await createTestDb(); p = createFakeProviders(db);
    const off = await make(false);
    const j = await landlordJob(off);
    expect(await visitChoices(db, off, j.e.id)).toEqual([]);
    const b = await bookEnquiry(db, p, off, j.e.id, { date: '2026-12-03', slot: 'exact', time: '09:00', extraPropertyIds: [j.out[1].id] }, WED);
    expect(b.extraProperties).toEqual([]);
    expect((b.endAt.getTime() - b.startAt.getTime()) / 60000).toBe(60);
    expect(await texts()).toHaveLength(1);
    expect((await texts())[0]).toBe("Gary Gas: you're booked for Thu 3 Dec 9am. Gary will text when they're on their way. Reply here if you need to change it.");
    const [day] = await listJobs(db, off, WED);
    expect(day.jobs[0].many).toBeNull();
    expect((await roundDay(db, p, off, '2026-12-03', WED)).stops[0].many).toBeNull();
  });
});
