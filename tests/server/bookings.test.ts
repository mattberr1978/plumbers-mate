import { describe, it, expect, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { bookings, enquiries, optOuts, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import { activeBooking, bookEnquiry, cancelBooking } from '@/server/bookings';
import { listInbox } from '@/server/inbox';
import { insertEngineer } from '../helpers';

const WED = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
let n = 0;
async function add(e: Partial<typeof enquiries.$inferInsert> = {}, owner = eng) {
  n++;
  const [row] = await withTenant(db, owner.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: owner.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: `+4477009002${String(n).padStart(2, '0')}`, jobType: 'service_cert', installToken: `bk${n}-${Math.random()}`, ...e }).returning(),
  );
  return row;
}
const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string });
const make = (on: boolean) => insertEngineer(db, { settings: { features: { bookIt: on } } });
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await make(true); });

it('is registered as a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.bookIt).toMatchObject({ demo: true, live: false });
});

describe('book it – on', () => {
  it('books, texts the customer, and takes the enquiry out of the inbox', async () => {
    const e = await add();
    const b = await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    expect(b).toMatchObject({ status: 'booked', bookedDate: '2026-12-03', slot: 'morning' });
    expect(b.startAt).toEqual(new Date('2026-12-03T08:00:00Z'));
    const t = await texts();
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ to: e.customerPhone });
    expect(t[0].body).toBe("Gary Gas: you're booked for Thu 3 Dec morning. Gary will text when they're on their way. Reply here if you need to change it.");
    expect((await listInbox(db, eng.id, WED)).map((r) => r.id)).not.toContain(e.id);
  });

  it('changing a booking moves it (one live booking) and texts again', async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-04', slot: 'exact', time: '14:15' }, WED);
    const all = await withTenant(db, eng.id, (tx) => tx.select().from(bookings));
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ bookedDate: '2026-12-04', slot: 'exact', exactTime: '14:15' });
    expect(all[0].endAt).toEqual(new Date('2026-12-04T15:15:00Z'));
    expect((await texts()).pop()!.body).toContain('Fri 4 Dec 2:15pm');
  });

  it('cancelling texts an apology and puts the enquiry back in the inbox', async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'afternoon' }, WED);
    await cancelBooking(db, p, eng, e.id, WED);
    expect(await activeBooking(db, eng.id, e.id)).toBeNull();
    const [row] = await withTenant(db, eng.id, (tx) => tx.select().from(bookings));
    expect(row.status).toBe('cancelled');
    expect((await texts()).pop()!.body).toMatch(/sorry.*cancel.*Thu 3 Dec afternoon/);
    expect((await listInbox(db, eng.id, WED)).map((r) => r.id)).toContain(e.id);
  });

  it('books an all-day install and tells the customer "all day"', async () => {
    const e = await add({ jobType: 'install' });
    const b = await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'allday' }, WED);
    expect(b.startAt).toEqual(new Date('2026-12-03T08:00:00Z'));
    expect(b.endAt).toEqual(new Date('2026-12-03T17:00:00Z'));
    expect((await texts()).pop()!.body).toMatch(/booked for Thu 3 Dec all day\./);
  });

  it('can be booked again after a cancellation', async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await cancelBooking(db, p, eng, e.id, WED);
    const b = await bookEnquiry(db, p, eng, e.id, { date: '2026-12-05', slot: 'evening' }, WED);
    expect(b.status).toBe('booked');
    expect((await activeBooking(db, eng.id, e.id))?.id).toBe(b.id);
  });

  it('does not text withheld numbers, landlines or people who said STOP, but still books', async () => {
    const w = await add({ phoneKind: 'withheld', customerPhone: null });
    const l = await add({ phoneKind: 'landline' });
    const s = await add();
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: s.customerPhone! }));
    for (const x of [w, l, s]) expect((await bookEnquiry(db, p, eng, x.id, { date: '2026-12-03', slot: 'morning' }, WED)).status).toBe('booked');
    expect(await texts()).toHaveLength(0);
  });

  it('books months ahead but refuses past days, beyond six months, bad slots, bad times and times already gone', async () => {
    const e = await add();
    const go = (i: Parameters<typeof bookEnquiry>[4]) => bookEnquiry(db, p, eng, e.id, i, WED);
    await expect(go({ date: '2026-12-01', slot: 'morning' })).rejects.toThrow();
    await expect(go({ date: '2027-06-30', slot: 'morning' })).rejects.toThrow(/six months/);
    await expect(go({ date: '2027-02-30', slot: 'morning' })).rejects.toThrow();
    await expect(go({ date: '2026-12-03', slot: 'night' as never })).rejects.toThrow();
    await expect(go({ date: '2026-12-03', slot: 'exact', time: '10:07' })).rejects.toThrow();
    await expect(go({ date: '2026-12-02', slot: 'exact', time: '09:00' })).rejects.toThrow(/gone/);
    expect((await go({ date: '2027-02-15', slot: 'morning' })).bookedDate).toBe('2027-02-15');
  });

  it('uses London time on the day the clocks go back', async () => {
    const e = await add({ jobType: 'no_heat' });
    const b = await bookEnquiry(db, p, eng, e.id, { date: '2026-10-25', slot: 'exact', time: '09:00' }, fixedClock('2026-10-24T12:00:00Z'));
    expect(b.startAt).toEqual(new Date('2026-10-25T09:00:00Z'));
    expect(b.endAt).toEqual(new Date('2026-10-25T10:00:00Z'));
    const e2 = await add();
    const c = await bookEnquiry(db, p, eng, e2.id, { date: '2026-03-29', slot: 'afternoon' }, fixedClock('2026-03-27T12:00:00Z'));
    expect(c.startAt).toEqual(new Date('2026-03-29T11:00:00Z'));
  });

  it('never reaches another engineer\'s enquiry', async () => {
    const other = await make(true);
    const theirs = await add({}, other);
    await expect(bookEnquiry(db, p, eng, theirs.id, { date: '2026-12-03', slot: 'morning' }, WED)).rejects.toThrow(/not found/);
  });
});

describe('book it – off', () => {
  it('does nothing: no booking, no text, enquiry stays in the inbox', async () => {
    {
      const off = false;
      const e2 = await make(off);
      const e = await add({}, e2);
      const before = await texts();
      await expect(bookEnquiry(db, p, e2, e.id, { date: '2026-12-03', slot: 'morning' }, WED)).rejects.toThrow(/switched off/);
      await expect(cancelBooking(db, p, e2, e.id, WED)).rejects.toThrow(/switched off/);
      expect(await db.select().from(bookings)).toHaveLength(0);
      expect(await texts()).toEqual(before);
      expect((await listInbox(db, e2.id, WED)).map((r) => r.id)).toContain(e.id);
      expect((await withTenant(db, e2.id, (tx) => tx.select().from(enquiries).where(eq(enquiries.id, e.id))))[0].status).toBe('open');
    }
  });
});

it('keeps bookings private to each engineer (row-level security)', async () => {
  const other = await make(true);
  const e = await add();
  await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
  expect(await withTenant(db, other.id, (tx) => tx.select().from(bookings))).toHaveLength(0);
});
