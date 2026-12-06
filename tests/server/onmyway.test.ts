import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, optOuts, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import { bookEnquiry, activeBooking } from '@/server/bookings';
import { sendOnMyWay, onMyWayText } from '@/server/onmyway';
import { listJobs } from '@/server/jobs';
import { insertEngineer } from '../helpers';

const WED = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer; let n = 0;
async function booked(date: string, e: Partial<typeof enquiries.$inferInsert> = {}, owner = eng) {
  n++;
  const [row] = await withTenant(db, owner.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: owner.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: `+4477009003${String(n).padStart(2, '0')}`, jobType: 'service_cert', installToken: `omw${n}-${Math.random()}`, postcode: 'SE13 5AA', outcode: 'SE13', ...e }).returning(),
  );
  await bookEnquiry(db, p, owner, row.id, { date, slot: 'morning' }, WED);
  return { e: row, b: (await activeBooking(db, owner.id, row.id))! };
}
const texts = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string });
const make = (features: Record<string, boolean>) => insertEngineer(db, { settings: { features } });
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await make({ bookIt: true, onMyWay: true }); });

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.onMyWay).toMatchObject({ demo: true, live: false });
});

it('words the text', () => {
  expect(onMyWayText('Gary', 12)).toBe("Gary's on his way – about 12 minutes.");
  expect(onMyWayText('Gary', 1)).toBe("Gary's on his way – about 1 minute.");
  expect(onMyWayText('Gary', null)).toBe("Gary's on his way.");
});

describe('on my way', () => {
  it('texts the travel time from the base postcode, once', async () => {
    const { e, b } = await booked('2026-12-02');
    const before = (await texts()).length;
    const r = await sendOnMyWay(db, p, eng, b.id, WED);
    expect(r.sent).toBe(true);
    const t = (await texts()).slice(before);
    expect(t).toHaveLength(1);
    expect(t[0].to).toBe(e.customerPhone);
    expect(t[0].body).toMatch(/^Gary's on his way – about \d+ minutes?\.$/);
    const again = await sendOnMyWay(db, p, eng, b.id, WED);
    expect(again.sent).toBe(false);
    expect(await texts()).toHaveLength(before + 1);
  });

  it('shows Sent in the jobs list', async () => {
    const { b } = await booked('2026-12-02');
    const row = async () => (await listJobs(db, eng, WED)).flatMap((d) => d.jobs).find((j) => j.bookingId === b.id)!;
    expect((await row()).canOnMyWay).toBe(true);
    expect((await row()).onMyWayAt).toBeNull();
    await sendOnMyWay(db, p, eng, b.id, WED);
    expect((await row()).onMyWayAt).toEqual(WED.now());
  });

  it('only works for today’s bookings', async () => {
    const { b } = await booked('2026-12-03');
    const before = (await texts()).length;
    expect((await sendOnMyWay(db, p, eng, b.id, WED)).sent).toBe(false);
    expect(await texts()).toHaveLength(before);
    const row = (await listJobs(db, eng, WED)).flatMap((d) => d.jobs).find((j) => j.bookingId === b.id)!;
    expect(row.canOnMyWay).toBe(false);
  });

  it('does not text a withheld number or a customer who said STOP, and lets him try again', async () => {
    const w = await booked('2026-12-02', { phoneKind: 'withheld', customerPhone: null });
    expect((await sendOnMyWay(db, p, eng, w.b.id, WED)).sent).toBe(false);
    const s = await booked('2026-12-02');
    await db.insert(optOuts).values({ engineerId: eng.id, phone: s.e.customerPhone! });
    const before = (await texts()).length;
    expect((await sendOnMyWay(db, p, eng, s.b.id, WED)).sent).toBe(false);
    expect(await texts()).toHaveLength(before);
    expect((await activeBooking(db, eng.id, s.e.id))!.onMyWayAt).toBeNull();
  });

  it('is off when the feature is off', async () => {
    const off = await make({ bookIt: true, onMyWay: false });
    const { b } = await booked('2026-12-02', {}, off);
    await expect(sendOnMyWay(db, p, off, b.id, WED)).rejects.toThrow();
    expect((await listJobs(db, off, WED)).flatMap((d) => d.jobs).every((j) => !j.canOnMyWay)).toBe(true);
  });

  it('cannot touch another engineer’s booking', async () => {
    const other = await make({ bookIt: true, onMyWay: true });
    const { b } = await booked('2026-12-02', {}, other);
    await expect(sendOnMyWay(db, p, eng, b.id, WED)).rejects.toThrow();
  });
});
