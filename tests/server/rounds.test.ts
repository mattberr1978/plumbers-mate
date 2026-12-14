import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { bookings, customers, documents, engineers, properties, type Engineer } from '@/db/schema';
import { sql } from 'drizzle-orm';
import { bookingWindow } from '@/domain/booking';
import { fixedClock } from '@/domain/time';
import { createFakeProviders } from '@/providers';
import { blankRecord } from '@/domain/gsr';
import { fakePostcodeLookup } from '@/providers/fake/geo';
import { areaCounts, comingRoundDays, customerPins, roundsOf, saveRounds } from '@/server/rounds';
import { insertEngineer } from '../helpers';

let db: Db; let eng: Engineer; let n = 0;
beforeEach(async () => {
  db = await createTestDb();
  eng = await insertEngineer(db, { settings: { features: { serviceRounds: true } } });
});
const fresh = async () => (await db.select().from(engineers).where(eq(engineers.id, eng.id)))[0];

async function record(address: string, checkDate: string, status: 'sent' | 'draft' = 'sent') {
  const r = { ...blankRecord(checkDate), propertyAddress: address };
  await withTenant(db, eng.id, (tx) => tx.insert(documents).values({
    engineerId: eng.id, type: 'gas_safety_record', number: `R${++n}`, customerName: 'Lena Landlord', propertyAddress: address,
    content: { record: r }, status, keepUntil: new Date('2030-01-01'),
  }));
}

describe('the areas Gary works in', () => {
  it('counts records and properties per area, most first, and suggests the usual day', async () => {
    await record('4 Elm Road, SE12 9XX', '2026-11-10'); // Tue
    await record('8 Ash Close, SE12 8QQ', '2026-11-17'); // Tue
    await record('1 Pine Row, SE12 8AB', '2026-11-24'); // Tue
    await record('2 Birch Way, SE9 4AB', '2026-11-11'); // Wed
    await record('3 Birch Way, SE9 4AB', '2026-11-12'); // Thu
    await record('5 Birch Way, SE9 4AB', '2026-11-13'); // Fri
    await record('9 Draft Lane, SE3 7AA', '2026-11-13', 'draft'); // not sent: not counted
    await withTenant(db, eng.id, async (tx) => {
      const [c] = await tx.insert(customers).values({ engineerId: eng.id, name: 'Sam Customer' }).returning();
      await tx.insert(properties).values({ engineerId: eng.id, customerId: c.id, address: '7 Cedar Road', postcode: 'SE12 0ZZ' });
    });
    expect(await areaCounts(db, eng, fakePostcodeLookup())).toEqual([
      { outcode: 'SE12', areaName: 'Lee', count: 4, suggestedDay: 2 },
      { outcode: 'SE9', areaName: 'Eltham', count: 3, suggestedDay: null }, // no day covers half
    ]);
  });

  it('nothing yet → no areas', async () => {
    expect(await areaCounts(db, eng)).toEqual([]);
  });
});

describe('saving service days', () => {
  it('saves the areas with a day ticked, and keeps other settings', async () => {
    const res = await saveRounds(db, eng, { areas: [{ outcode: 'se12', days: [2] }, { outcode: 'SE9', days: [] }], perDay: 6, start: '08:00' });
    expect(res).toEqual({ ok: true });
    const after = await fresh();
    expect(roundsOf(after)).toEqual({ areas: [{ outcode: 'SE12', days: [2] }], perDay: 6, start: '08:00' });
    expect(after.settings.callbackFrom).toBe(eng.settings.callbackFrom);
  });

  it('refuses nonsense', async () => {
    expect((await saveRounds(db, eng, { areas: [], perDay: 0, start: '09:00' })).ok).toBe(false);
    expect((await saveRounds(db, eng, { areas: [{ outcode: 'SE12 9XX', days: [2] }], perDay: 7, start: '09:00' })).ok).toBe(false);
    expect((await saveRounds(db, eng, { areas: [{ outcode: 'SE12', days: [0] }], perDay: 7, start: '09:00' })).ok).toBe(false);
    expect((await fresh()).settings.rounds).toBeUndefined();
  });

  it('SR5: keeps a London traffic setting of None, Normal or Heavy, and refuses anything else', async () => {
    expect(await saveRounds(db, eng, { areas: [{ outcode: 'SE12', days: [2] }], perDay: 7, start: '09:00', trafficFactor: 1.5 })).toEqual({ ok: true });
    expect(roundsOf(await fresh()).trafficFactor).toBe(1.5);
    const kept = await fresh();
    expect(await saveRounds(db, kept, { areas: [{ outcode: 'SE12', days: [2] }], perDay: 6, start: '09:00' })).toEqual({ ok: true });
    expect(roundsOf(await fresh()).trafficFactor).toBe(1.5); // not on the form → unchanged
    expect(await saveRounds(db, await fresh(), { areas: [], perDay: 7, start: '09:00', trafficFactor: 1.3 })).toEqual({ ok: true });
    expect(roundsOf(await fresh()).trafficFactor).toBe(1.3);
    expect(await saveRounds(db, await fresh(), { areas: [], perDay: 7, start: '09:00', trafficFactor: 1 })).toEqual({ ok: true });
    expect(roundsOf(await fresh()).trafficFactor).toBe(1);
    expect((await saveRounds(db, await fresh(), { areas: [], perDay: 7, start: '09:00', trafficFactor: 2 })).ok).toBe(false);
    expect(roundsOf(await fresh()).trafficFactor).toBe(1);
  });

  it('does nothing with the feature off', async () => {
    const off = await insertEngineer(db, { settings: { features: { serviceRounds: false } } });
    expect((await saveRounds(db, off, { areas: [], perDay: 7, start: '09:00' })).ok).toBe(false);
  });

  it('defaults: 7 a day from 9am', () => {
    expect(roundsOf(eng)).toEqual({ areas: [], perDay: 7, start: '09:00' });
  });
});

describe('SR3: coming round days', () => {
  const setRounds = async (settings: Record<string, unknown> = {}) => {
    await db.update(engineers).set({ settings: { ...eng.settings, ...settings, rounds: { areas: [{ outcode: 'SE12', days: [2] }, { outcode: 'SE3', days: [3] }], perDay: 7, start: '09:00' } } }).where(eq(engineers.id, eng.id));
    eng = await fresh();
  };
  const pencil = async (date: string, time: string, status: 'pencilled' | 'booked' = 'pencilled') => {
    const { start, end } = bookingWindow(date, 'exact', 'service_cert', time);
    const [d] = await db.insert(documents).values({ engineerId: eng.id, type: 'gas_safety_record', number: `R${++n}`, customerName: 'Lena Landlord', propertyAddress: `${n} Lee Road, SE12 8AA`, status: 'sent', keepUntil: new Date('2030-01-01') }).returning();
    await db.insert(bookings).values({ engineerId: eng.id, documentId: d.id, bookedDate: date, slot: 'exact', exactTime: time, startAt: start, endAt: end, status });
  };
  beforeEach(async () => { await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`); });

  it('four weeks of round days, skipping bank holidays and away days, with "5 of 7"-style counts', async () => {
    await setRounds({ away: { until: '2027-12-16' } });
    await pencil('2027-12-21', '09:00');
    await pencil('2027-12-21', '10:00', 'booked');
    const days = await comingRoundDays(db, createFakeProviders(db), eng, fixedClock('2027-12-13T10:00:00Z'));
    expect(days.map((d) => d.date)).toEqual(['2027-12-21', '2027-12-22', '2027-12-29', '2028-01-04', '2028-01-05']);
    expect(days[0]).toMatchObject({ title: 'Tue 21 Dec · Lee', booked: 1, pencilled: 1, perDay: 7 });
    expect(days[0].totalMinutes).toBeGreaterThan(0);
    expect(days[1]).toMatchObject({ title: 'Wed 22 Dec · Blackheath', booked: 0, pencilled: 0, totalMinutes: null });
  });

  it('nothing when service days are off, or no areas are set', async () => {
    const p = createFakeProviders(db);
    expect(await comingRoundDays(db, p, eng, fixedClock('2027-12-13T10:00:00Z'))).toEqual([]);
    await setRounds();
    await db.update(engineers).set({ settings: { ...eng.settings, features: { serviceRounds: false } } }).where(eq(engineers.id, eng.id));
    expect(await comingRoundDays(db, p, await fresh(), fixedClock('2027-12-13T10:00:00Z'))).toEqual([]);
  });

  it('customer map: one pin per postcode from properties and records, coloured by round day, and no names', async () => {
    await setRounds();
    await record('4 Burnt Ash Hill, SE12 0AA', '2026-11-10');
    await record('9 Blackheath Village, SE3 9RW', '2026-11-11');
    await record('2 Court Road, SE9 1QP', '2026-11-12');
    await record('No postcode here', '2026-11-12');
    const [c] = await withTenant(db, eng.id, (tx) => tx.insert(customers).values({ engineerId: eng.id, name: 'Pat Owner' }).returning());
    await withTenant(db, eng.id, (tx) => tx.insert(properties).values({ engineerId: eng.id, customerId: c.id, address: '5 Burnt Ash Hill', postcode: 'SE12 0AA' }));
    const pins = await customerPins(db, createFakeProviders(db), eng);
    expect(pins.map((p) => [p.outcode, p.day]).sort()).toEqual([['SE12', 2], ['SE3', 3], ['SE9', null]]);
    expect(JSON.stringify(pins)).not.toMatch(/Pat|Lena|Burnt|Court/);
  });
});
