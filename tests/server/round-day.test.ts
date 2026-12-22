import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { bookings, certReminders, documents, enquiries, type Engineer } from '@/db/schema';
import { bookingWindow } from '@/domain/booking';
import { fixedClock } from '@/domain/time';
import { createFakeProviders, type Providers } from '@/providers';
import { estimateMinutesAt, type Point } from '@/domain/route';
import { roundDay, tidyOrder } from '@/server/round-day';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer; let n = 0;
const FLAGS = { paperwork: true, certificates: true, certReminders: true, bookIt: true, autoRebook: true, serviceRounds: true };
const ROUNDS = { areas: [{ outcode: 'SE12', days: [2] }, { outcode: 'SE9', days: [2] }], perDay: 7, start: '09:00' };
const clock = fixedClock('2027-01-05T10:00:00Z');
const TUE = '2027-01-12';

async function setUp(features: Record<string, boolean> = FLAGS) {
  eng = await insertEngineer(db, { settings: { features, rounds: ROUNDS } });
}

/** A visit pencilled in (or booked) from a record for this address. */
async function visit(name: string, address: string, time: string, status: 'pencilled' | 'booked' = 'pencilled', date = TUE) {
  const [d] = await db.insert(documents).values({
    engineerId: eng.id, type: 'gas_safety_record', number: `R${++n}`, customerName: name, customerPhone: '07700 900321', propertyAddress: address,
    status: 'sent', keepUntil: new Date('2030-01-01'),
  }).returning();
  const { start, end } = bookingWindow(date, 'exact', 'service_cert', time);
  const [b] = await db.insert(bookings).values({ engineerId: eng.id, documentId: d.id, bookedDate: date, slot: 'exact', exactTime: time, startAt: start, endAt: end, status }).returning();
  return { d, b };
}

/** A job booked from an enquiry. */
async function job(name: string, postcode: string | null, time: string, address: string | null = null) {
  const [e] = await db.insert(enquiries).values({
    engineerId: eng.id, source: 'call', urgency: 2, customerName: name, customerPhone: '+447700900555', phoneKind: 'mobile', postcode, address,
    outcode: postcode?.split(' ')[0] ?? null, installToken: `t${++n}`,
  }).returning();
  const { start, end } = bookingWindow(TUE, 'exact', 'service_cert', time);
  await db.insert(bookings).values({ engineerId: eng.id, enquiryId: e.id, bookedDate: TUE, slot: 'exact', exactTime: time, startAt: start, endAt: end, status: 'booked' });
  return e;
}

beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
  p = createFakeProviders(db);
  n = 0;
});

describe('roundDay', () => {
  it('stops in booked-time order, legs from home, a title from the round areas', async () => {
    await setUp();
    await visit('Pat Second', '2 Court Road, Eltham, SE9 1QP', '10:00');
    await job('Ann First', 'SE12 8LJ', '09:00', '1 Lee Road');
    const day = await roundDay(db, p, eng, TUE, clock);
    expect(day.title).toBe('Tue 12 Jan · Lee & Eltham');
    expect(day.base.postcode).toBe('SE12 8AA');
    expect(day.base.point).not.toBeNull();
    expect(day.stops.map((s) => [s.n, s.name, s.postcode])).toEqual([[1, 'Ann First', 'SE12 8LJ'], [2, 'Pat Second', 'SE9 1QP']]);
    expect(day.stops[0].legMinutes).toBeGreaterThan(0);
    expect(day.stops[1].legMinutes).toBeGreaterThan(day.stops[0].legMinutes!);
    expect(day.totalMinutes).toBe(day.stops[0].legMinutes! + day.stops[1].legMinutes!);
    expect(day.complete).toBe(true);
    expect(day.estimated).toBe(true); // SR5: the demo has no road data, so its times are estimates
    expect(day.stops[1].directionsUrl).toBe(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent('2 Court Road, Eltham, SE9 1QP')}`);
    expect(day.stops[0].time).toBe('9am');
  });

  it('a stop with no postcode (or one nobody knows) has no map point; the rest still map and the total is "at least"', async () => {
    await setUp();
    await job('No Postcode', null, '09:00', 'Flat 2, somewhere');
    await job('Known', 'SE12 8LJ', '10:00');
    await job('Unknown', 'ZZ9 9ZZ', '11:00');
    const day = await roundDay(db, p, eng, TUE, clock);
    expect(day.stops.map((s) => s.point === null)).toEqual([true, false, true]);
    expect(day.stops[0].legMinutes).toBeNull();
    expect(day.stops[1].legMinutes).toBeGreaterThan(0); // from home, past the stop with no point
    expect(day.complete).toBe(false);
  });

  it('two stops at the same postcode: separate pins, a short leg', async () => {
    await setUp();
    await visit('Flat A', 'Flat A, 9 Burnt Ash Hill, SE12 0AA', '09:00');
    await visit('Flat B', 'Flat B, 9 Burnt Ash Hill, SE12 0AA', '10:00');
    const day = await roundDay(db, p, eng, TUE, clock);
    expect(day.stops[0].point).not.toEqual(day.stops[1].point);
    expect(day.stops[1].legMinutes).toBeLessThanOrEqual(2);
  });

  it('no round set for that weekday: the title uses the stops\' areas', async () => {
    await setUp();
    await visit('Wed One', '3 Lewisham High St, SE13 5AA', '09:00', 'pencilled', '2027-01-13');
    expect((await roundDay(db, p, eng, '2027-01-13', clock)).title).toBe('Wed 13 Jan · Lewisham');
  });

  it('AP2: a finished job is marked done; the rest are not', async () => {
    await setUp();
    const e = await job('Ann First', 'SE12 8LJ', '09:00');
    await job('Bob Second', 'SE12 8LJ', '11:00');
    await visit('Pat Third', '2 Court Road, Eltham, SE9 1QP', '13:00');
    await db.update(enquiries).set({ status: 'done' }).where(sql`${enquiries.id} = ${e.id}`);
    const day = await roundDay(db, p, eng, TUE, clock);
    expect(day.stops.map((s) => [s.name, s.done])).toEqual([['Ann First', true], ['Bob Second', false], ['Pat Third', false]]);
  });

  it('AP2: "home by" is the last job\'s end plus the drive home', async () => {
    await setUp();
    await job('Ann First', 'SE12 8LJ', '09:00');
    await job('Last One', 'SE9 1QP', '15:00');
    const day = await roundDay(db, p, eng, TUE, clock);
    // Last job 3–4pm, then a short drive from SE9 back to SE12.
    expect(day.homeBy).toMatch(/^4(:\d{2})?pm$/);
    expect(day.homeBy).not.toBe('4pm');
  });

  it('AP2: no "home by" with no jobs, or when the last job has no map point', async () => {
    await setUp();
    expect((await roundDay(db, p, eng, TUE, clock)).homeBy).toBeNull();
    await job('Ann First', 'SE12 8LJ', '09:00');
    await job('Unknown', 'ZZ9 9ZZ', '11:00');
    expect((await roundDay(db, p, eng, TUE, clock)).homeBy).toBeNull();
  });

  it('one visit: one leg from home and nothing to tidy', async () => {
    await setUp();
    await visit('Only', '2 Court Road, Eltham, SE9 1QP', '09:00');
    const day = await roundDay(db, p, eng, TUE, clock);
    expect(day.stops).toHaveLength(1);
    expect(day.stops[0].legMinutes).toBeGreaterThan(0);
    expect(day.tidySaves).toBeNull();
  });
});

describe('roundDay: road route and London traffic (SR5)', () => {
  const routed: Point[][] = [];
  /** Road route: 10 min, then 20 min, then 30 min… along a made-up road line. */
  const withRoute = () => {
    p = { ...p, geo: { ...p.geo, route: async (pts: Point[]) => { routed.push(pts); return { legSeconds: pts.slice(1).map((_, i) => (i + 1) * 600), line: [[0, 51], [0.01, 51.01], [0.02, 51.02]] as [number, number][] }; } } };
  };
  beforeEach(() => { routed.length = 0; });

  it('legs come from the road route with London traffic (×1.3), the line follows the roads', async () => {
    await setUp();
    withRoute();
    await job('Ann First', 'SE12 8LJ', '09:00', '1 Lee Road');
    await visit('Pat Second', '2 Court Road, Eltham, SE9 1QP', '10:00');
    const day = await roundDay(db, p, eng, TUE, clock);
    expect(day.stops.map((s) => s.legMinutes)).toEqual([13, 26]);
    expect(day.totalMinutes).toBe(39);
    expect(day.estimated).toBe(false);
    expect(day.complete).toBe(true);
    expect(day.line).toEqual({ coords: [[0, 51], [0.01, 51.01], [0.02, 51.02]], road: true });
    expect(routed).toHaveLength(1);
    expect(routed[0]).toHaveLength(3);
  });

  it('traffic "none" (1): road minutes exactly as given', async () => {
    eng = await insertEngineer(db, { settings: { features: FLAGS, rounds: { ...ROUNDS, trafficFactor: 1 } } });
    withRoute();
    await job('Ann First', 'SE12 8LJ', '09:00');
    await job('Pat Second', 'SE9 1QP', '10:00');
    expect((await roundDay(db, p, eng, TUE, clock)).stops.map((s) => s.legMinutes)).toEqual([10, 20]);
  });

  it('no road data: London estimates with traffic, marked as estimates, a straight line through the pins', async () => {
    await setUp();
    await job('Ann First', 'SE12 8LJ', '09:00');
    await job('Pat Second', 'SE9 1QP', '10:00');
    const day = await roundDay(db, p, eng, TUE, clock);
    const base = day.base.point!, a = day.stops[0].point!, b = day.stops[1].point!;
    expect(day.stops.map((s) => s.legMinutes)).toEqual([Math.round(estimateMinutesAt(base, a, true) * 1.3), Math.round(estimateMinutesAt(a, b, true) * 1.3)]);
    expect(day.estimated).toBe(true);
    expect(day.line).toEqual({ coords: [[base.lng, base.lat], [a.lng, a.lat], [b.lng, b.lat]], road: false });
  });

  it('a stop with no map point is left out of the route; it has no leg and the total is "at least"', async () => {
    await setUp();
    withRoute();
    await job('Known', 'SE12 8LJ', '09:00');
    await job('Unknown', 'ZZ9 9ZZ', '10:00');
    await job('Also known', 'SE9 1QP', '11:00');
    const day = await roundDay(db, p, eng, TUE, clock);
    expect(routed[0]).toHaveLength(3);
    expect(day.stops.map((s) => s.legMinutes)).toEqual([13, null, 26]);
    expect(day.complete).toBe(false);
  });

  it('"Tidy the order" asks for the new order\'s route, not the old one', async () => {
    await setUp();
    await visit('East One', '1 Eltham High St, SE9 1QP', '09:00');
    await visit('West One', '1 Lewisham Rd, SE13 5AA', '10:00');
    await visit('East Two', '2 Well Hall Rd, SE9 6TU', '11:00');
    withRoute();
    await roundDay(db, p, eng, TUE, clock);
    await tidyOrder(db, p, eng, TUE, clock);
    await roundDay(db, p, eng, TUE, clock);
    expect(routed).toHaveLength(2);
    expect(routed[1]).not.toEqual(routed[0]);
  });
});

describe('tidyOrder', () => {
  // East, west, east, west from Lee: a silly order.
  async function zigzag() {
    const a = await visit('East One', '1 Eltham High St, SE9 1QP', '09:00');
    const b = await visit('West One', '1 Lewisham Rd, SE13 5AA', '10:00');
    const c = await visit('East Two', '2 Well Hall Rd, SE9 6TU', '11:00');
    const d = await visit('West Two', '2 Lewisham Rd, SE13 5BS', '12:00');
    return { a, b, c, d };
  }
  const times = async () => Object.fromEntries((await db.select().from(bookings)).map((b) => [b.id, b.exactTime]));

  it('offers to tidy only when it saves 10 minutes or more, then hands out the times in the new order', async () => {
    await setUp();
    const v = await zigzag();
    const before = await roundDay(db, p, eng, TUE, clock);
    expect(before.tidySaves).toBeGreaterThanOrEqual(10);
    const r = await tidyOrder(db, p, eng, TUE, clock);
    expect(r.savedMinutes).toBe(before.tidySaves);
    expect(r.moved).toBeGreaterThan(0);
    const after = await roundDay(db, p, eng, TUE, clock);
    expect(after.totalMinutes).toBe(before.totalMinutes - r.savedMinutes);
    expect(after.tidySaves).toBeNull();
    expect(Object.values(await times()).sort()).toEqual(['09:00', '10:00', '11:00', '12:00']);
    const t = await times();
    // The two east ones and the two west ones end up next to each other.
    const pos = (id: string) => ['09:00', '10:00', '11:00', '12:00'].indexOf(t[id]!);
    expect(Math.abs(pos(v.a.b.id) - pos(v.c.b.id))).toBe(1);
    expect(Math.abs(pos(v.b.b.id) - pos(v.d.b.id))).toBe(1);
  });

  it('booked and offered visits keep their times', async () => {
    await setUp();
    const v = await zigzag();
    await db.update(bookings).set({ status: 'booked' }).where(sql`id = ${v.b.b.id}`);
    await db.insert(certReminders).values({ engineerId: eng.id, documentId: v.c.d.id, phone: '+447700900321', propertyAddress: 'x', dueDate: '2027-02-01', status: 'offered' });
    await tidyOrder(db, p, eng, TUE, clock);
    const t = await times();
    expect(t[v.b.b.id]).toBe('10:00');
    expect(t[v.c.b.id]).toBe('11:00');
  });

  it('a small saving changes nothing', async () => {
    await setUp();
    await visit('Near', '1 Lee Rd, SE12 8LJ', '09:00');
    await visit('Next door', '2 Lee Rd, SE12 8LX', '10:00');
    expect((await roundDay(db, p, eng, TUE, clock)).tidySaves).toBeNull();
    expect(await tidyOrder(db, p, eng, TUE, clock)).toEqual({ moved: 0, savedMinutes: 0 });
  });

  it('with service days off, nothing moves', async () => {
    await setUp({ ...FLAGS, serviceRounds: false });
    await zigzag();
    expect(await tidyOrder(db, p, eng, TUE, clock)).toEqual({ moved: 0, savedMinutes: 0 });
  });
});
