import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { dayRoutes, driveMinutes, geoPoints } from '@/db/schema';
import { estimateMinutesAt, type Point } from '@/domain/route';
import type { Geo } from '@/providers/types';
import { dayRoute, minutesGrid, pointsFor } from '@/server/geo';

let db: Db;
const lee: Point = { lat: 51.45075, lng: 0.01404 };
const eltham: Point = { lat: 51.45976, lng: 0.06512 };
const catford: Point = { lat: 51.44828, lng: -0.01493 };
const KNOWN: Record<string, Point> = { 'SE12 8AA': lee, 'SE9 1QP': eltham, 'SE6 2AA': catford };

type Route = { legSeconds: number[]; line: [number, number][] } | null;
const fixedRoute = (pts: Point[]): Route => ({ legSeconds: pts.slice(1).map((_, i) => 600 + i * 61), line: pts.map((p) => [p.lng, p.lat]) });

function spyGeo(road: (pts: Point[]) => (number | null)[][] | null = (pts) => pts.map((_, i) => pts.map((__, j) => (i === j ? null : 10 + i + j))), route: (pts: Point[]) => Route = fixedRoute) {
  const calls = { points: [] as string[][], road: 0, route: [] as Point[][] };
  const geo: Geo = {
    async points(pcs) { calls.points.push(pcs); return new Map(pcs.filter((p) => KNOWN[p]).map((p) => [p, KNOWN[p]])); },
    async outcodePoint() { return null; },
    async roadMinutes(pts) { calls.road++; return road(pts); },
    async route(pts) { calls.route.push(pts); return route(pts); },
  };
  return { geo, calls };
}

beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
});

describe('pointsFor', () => {
  it('asks only for postcodes not cached, tidies them, then caches', async () => {
    const { geo, calls } = spyGeo();
    const first = await pointsFor(db, { geo }, ['se12 8aa', 'SE9 1QP', 'ZZ9 9ZZ']);
    expect(first.get('SE12 8AA')).toEqual(lee);
    expect(first.has('ZZ9 9ZZ')).toBe(false);
    expect(calls.points).toEqual([['SE12 8AA', 'SE9 1QP', 'ZZ9 9ZZ']]);
    const again = await pointsFor(db, { geo }, ['SE12 8AA', 'SE6 2AA']);
    expect(calls.points[1]).toEqual(['SE6 2AA']);
    expect(again.get('SE12 8AA')).toEqual(lee);
    expect(again.get('SE6 2AA')).toEqual(catford);
  });

  it('a point older than a year is fetched again', async () => {
    const { geo, calls } = spyGeo();
    await db.insert(geoPoints).values({ postcode: 'SE12 8AA', lat: 1, lng: 1, fetchedAt: new Date(Date.now() - 366 * 86_400_000) });
    expect((await pointsFor(db, { geo }, ['SE12 8AA'])).get('SE12 8AA')).toEqual(lee);
    expect(calls.points).toEqual([['SE12 8AA']]);
  });
});

const stops = [{ postcode: 'SE12 8AA', point: lee }, { postcode: 'SE9 1QP', point: eltham }, { postcode: 'SE6 2AA', point: catford }];

describe('minutesGrid', () => {
  it('one road-times call for the missing legs, then cached legs are reused', async () => {
    const { geo, calls } = spyGeo();
    const a = await minutesGrid(db, { geo }, stops);
    expect(a.estimated).toBe(false);
    expect(a.grid[0][1]).toBe(11);
    expect(a.grid[1][2]).toBe(13);
    expect(a.grid[0][0]).toBeNull();
    expect(calls.road).toBe(1);
    const b = await minutesGrid(db, { geo }, stops);
    expect(calls.road).toBe(1);
    expect(b).toEqual(a);
  });

  it('legs older than 90 days are asked for again', async () => {
    const { geo, calls } = spyGeo();
    await minutesGrid(db, { geo }, stops);
    await db.update(driveMinutes).set({ fetchedAt: new Date(Date.now() - 91 * 86_400_000) });
    await minutesGrid(db, { geo }, stops);
    expect(calls.road).toBe(2);
  });

  it('no road times → "about" estimates, and nothing cached', async () => {
    const { geo } = spyGeo(() => null);
    const g = await minutesGrid(db, { geo }, stops);
    expect(g.estimated).toBe(true);
    expect(g.grid[0][1]).toBe(estimateMinutesAt(lee, eltham, true)); // London: the slower estimate
    expect(await db.select().from(driveMinutes)).toHaveLength(0);
  });

  it('two stops at the same postcode are a minute apart, without asking', async () => {
    const { geo, calls } = spyGeo();
    const g = await minutesGrid(db, { geo }, [stops[0], { postcode: 'SE12 8AA', point: lee }]);
    expect(g.grid[0][1]).toBe(1);
    expect(g.estimated).toBe(false);
    expect(calls.road).toBe(0);
  });
});

describe('dayRoute (SR5)', () => {
  it('one call on a miss, raw minutes (rounded up, at least 1) cached by the ordered postcodes, then reused', async () => {
    const { geo, calls } = spyGeo();
    const a = await dayRoute(db, { geo }, stops);
    expect(a!.legMinutes).toEqual([10, 12]); // 600 s, 661 s
    expect(a!.line).toEqual(stops.map((s) => [s.point.lng, s.point.lat]));
    expect(calls.route).toEqual([stops.map((s) => s.point)]);
    expect((await db.select().from(dayRoutes))[0].routeKey).toBe('SE12 8AA>SE9 1QP>SE6 2AA');
    expect(await dayRoute(db, { geo }, stops)).toEqual(a);
    expect(calls.route).toHaveLength(1);
  });

  it('a new order is a new route (the old one is not used)', async () => {
    const { geo, calls } = spyGeo();
    await dayRoute(db, { geo }, stops);
    await dayRoute(db, { geo }, [stops[0], stops[2], stops[1]]);
    expect(calls.route).toHaveLength(2);
    expect(calls.route[1]).toEqual([lee, catford, eltham]);
  });

  it('the same postcode twice in a row: both points go, a 0-second leg is 1 min', async () => {
    const { geo, calls } = spyGeo(undefined, (pts) => ({ legSeconds: [0, 300], line: pts.map((p) => [p.lng, p.lat]) }));
    const r = await dayRoute(db, { geo }, [stops[0], { postcode: 'SE12 8AA', point: lee }, stops[1]]);
    expect(calls.route[0]).toHaveLength(3);
    expect(r!.legMinutes).toEqual([1, 5]);
  });

  it('no road data → null and nothing cached', async () => {
    const { geo } = spyGeo(undefined, () => null);
    expect(await dayRoute(db, { geo }, stops)).toBeNull();
    expect(await db.select().from(dayRoutes)).toHaveLength(0);
  });

  it('a route older than 30 days is asked for again', async () => {
    const { geo, calls } = spyGeo();
    await dayRoute(db, { geo }, stops);
    await db.update(dayRoutes).set({ fetchedAt: new Date(Date.now() - 31 * 86_400_000) });
    await dayRoute(db, { geo }, stops);
    expect(calls.route).toHaveLength(2);
  });

  it('fewer than two stops: nothing to ask', async () => {
    const { geo, calls } = spyGeo();
    expect(await dayRoute(db, { geo }, [stops[0]])).toBeNull();
    expect(calls.route).toHaveLength(0);
  });
});
