/**
 * SR3: map points and road minutes, cached so a day page asks the outside services as little as possible.
 * Points are kept a year, road minutes 90 days, a day's road route (SR5) 30 days. Failed calls are never cached.
 */
import { and, eq, gt, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { dayRoutes, driveMinutes, geoPoints } from '@/db/schema';
import { estimateMinutesAt, isLondon, type Point } from '@/domain/route';
import type { Providers } from '@/providers';
import { wholePostcode } from './addresses';

const DAY_MS = 86_400_000;
export const POINT_DAYS = 365;
export const MINUTES_DAYS = 90;
export const ROUTE_DAYS = 30;
/** Two stops at the same postcode (flats, a landlord's batch): a minute's walk, no need to ask. */
export const SAME_POSTCODE_MINUTES = 1;

/** Map points for these postcodes (tidied: "se128aa" → "SE12 8AA"). Unknown ones are missing from the answer. */
export async function pointsFor(db: Db, p: Pick<Providers, 'geo'>, postcodes: string[], now = new Date()): Promise<Map<string, Point>> {
  const wanted = [...new Set(postcodes.map((pc) => wholePostcode(pc ?? '')).filter((pc): pc is string => !!pc))];
  const out = new Map<string, Point>();
  if (!wanted.length) return out;
  const cached = await db.select().from(geoPoints).where(and(inArray(geoPoints.postcode, wanted), gt(geoPoints.fetchedAt, new Date(now.getTime() - POINT_DAYS * DAY_MS))));
  for (const c of cached) out.set(c.postcode, { lat: c.lat, lng: c.lng });
  const missing = wanted.filter((pc) => !out.has(pc));
  if (!missing.length) return out;
  const found = await p.geo.points(missing).catch(() => new Map<string, Point>());
  for (const pc of missing) {
    const pt = found.get(pc);
    if (!pt) continue;
    out.set(pc, pt);
    await db.insert(geoPoints).values({ postcode: pc, lat: pt.lat, lng: pt.lng, fetchedAt: now })
      .onConflictDoUpdate({ target: geoPoints.postcode, set: { lat: pt.lat, lng: pt.lng, fetchedAt: now } });
  }
  return out;
}

/**
 * Road minutes between every pair of stops (grid[i][i] is empty). Uses cached legs first and asks for the rest in one
 * go. If there are no road times, those legs are "about" estimates (`estimated: true`, slower in London) and nothing
 * is cached. Raw minutes: no traffic added.
 */
export async function minutesGrid(db: Db, p: Pick<Providers, 'geo'>, stops: { postcode: string; point: Point }[], now = new Date()): Promise<{ grid: (number | null)[][]; estimated: boolean }> {
  const n = stops.length;
  const grid: (number | null)[][] = stops.map(() => stops.map(() => null));
  const pcs = [...new Set(stops.map((s) => s.postcode))];
  const known = new Map<string, number>();
  if (pcs.length > 1) {
    const rows = await db.select().from(driveMinutes).where(and(inArray(driveMinutes.fromPostcode, pcs), inArray(driveMinutes.toPostcode, pcs), gt(driveMinutes.fetchedAt, new Date(now.getTime() - MINUTES_DAYS * DAY_MS))));
    for (const r of rows) known.set(`${r.fromPostcode}>${r.toPostcode}`, r.minutes);
  }
  const missing: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (stops[i].postcode === stops[j].postcode) { grid[i][j] = SAME_POSTCODE_MINUTES; continue; }
      const m = known.get(`${stops[i].postcode}>${stops[j].postcode}`);
      if (m !== undefined) grid[i][j] = m; else missing.push([i, j]);
    }
  }
  if (!missing.length) return { grid, estimated: false };

  // One call, one row per postcode.
  const at = new Map(pcs.map((pc, k) => [pc, k]));
  const points = pcs.map((pc) => stops.find((s) => s.postcode === pc)!.point);
  const road = await p.geo.roadMinutes(points).catch(() => null);
  let estimated = false;
  const save: (typeof driveMinutes.$inferInsert)[] = [];
  for (const [i, j] of missing) {
    const m = road?.[at.get(stops[i].postcode)!]?.[at.get(stops[j].postcode)!];
    if (typeof m === 'number') {
      grid[i][j] = m;
      save.push({ fromPostcode: stops[i].postcode, toPostcode: stops[j].postcode, minutes: m, fetchedAt: now });
    } else {
      grid[i][j] = estimateMinutesAt(stops[i].point, stops[j].point, isLondon(stops[i].postcode) || isLondon(stops[j].postcode));
      estimated = true;
    }
  }
  const unique = [...new Map(save.map((s) => [`${s.fromPostcode}>${s.toPostcode}`, s])).values()];
  for (const s of unique) {
    await db.insert(driveMinutes).values(s).onConflictDoUpdate({ target: [driveMinutes.fromPostcode, driveMinutes.toPostcode], set: { minutes: s.minutes, fetchedAt: now } });
  }
  return { grid, estimated };
}

/**
 * SR5: the day's route along the roads, through the stops in this order: raw road minutes for each leg (at least 1,
 * no traffic added) and the road line. Cached by the ordered postcodes, so a new order is a new route. One call on a
 * miss; null (and nothing cached) when there's no road data.
 */
export async function dayRoute(db: Db, p: Pick<Providers, 'geo'>, stops: { postcode: string; point: Point }[], now = new Date()): Promise<{ legMinutes: number[]; line: [number, number][] } | null> {
  if (stops.length < 2) return null;
  const key = stops.map((s) => s.postcode).join('>');
  const [hit] = await db.select().from(dayRoutes).where(and(eq(dayRoutes.routeKey, key), gt(dayRoutes.fetchedAt, new Date(now.getTime() - ROUTE_DAYS * DAY_MS))));
  if (hit && hit.legMinutes.length === stops.length - 1) return { legMinutes: hit.legMinutes, line: hit.line };
  const r = await p.geo.route(stops.map((s) => s.point)).catch(() => null);
  if (!r || r.legSeconds.length !== stops.length - 1 || r.line.length < 2) return null;
  const legMinutes = r.legSeconds.map((s) => Math.max(1, Math.ceil(s / 60)));
  await db.insert(dayRoutes).values({ routeKey: key, legMinutes, line: r.line, fetchedAt: now })
    .onConflictDoUpdate({ target: dayRoutes.routeKey, set: { legMinutes, line: r.line, fetchedAt: now } });
  return { legMinutes, line: r.line };
}
