import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { driveMinutes, geoPoints } from '@/db/schema';
import { estimateMinutes, type Point } from '@/domain/route';
import type { Geo } from '@/providers/types';
import { minutesGrid, pointsFor } from '@/server/geo';

let db: Db;
const lee: Point = { lat: 51.45075, lng: 0.01404 };
const eltham: Point = { lat: 51.45976, lng: 0.06512 };
const catford: Point = { lat: 51.44828, lng: -0.01493 };
const KNOWN: Record<string, Point> = { 'SE12 8AA': lee, 'SE9 1QP': eltham, 'SE6 2AA': catford };

function spyGeo(road: (pts: Point[]) => (number | null)[][] | null = (pts) => pts.map((_, i) => pts.map((__, j) => (i === j ? null : 10 + i + j)))) {
  const calls = { points: [] as string[][], road: 0 };
  const geo: Geo = {
    async points(pcs) { calls.points.push(pcs); return new Map(pcs.filter((p) => KNOWN[p]).map((p) => [p, KNOWN[p]])); },
    async outcodePoint() { return null; },
    async roadMinutes(pts) { calls.road++; return road(pts); },
  };
  return { geo, calls };
}

beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE geo_points, drive_minutes`);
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
    expect(g.grid[0][1]).toBe(estimateMinutes(lee, eltham));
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
