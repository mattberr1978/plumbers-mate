/**
 * RD: Route day – a day's list of addresses with AM/PM windows, worked through in a sensible order.
 * The list comes in pasted or as a CSV / text file; each stop ends Done, No access (reason, note, photos) or Later.
 * The order is worked out again after every stop, from where Gary is (the last stop he finished).
 */
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { routeDays, routeStops, type Engineer, type RouteDay, type RouteStop } from '@/db/schema';
import { cleanRef, cleanStops, cleanTitle, readList, tidyAddress } from '@/domain/list-reader';
import { JOB_TYPES, SLOT_HOURS, chanceIt, planRest, type JobType, type PlannedStop, type PlanStop } from '@/domain/route-day';
import { stopPay } from '@/domain/contract-pay';
import { getContract } from './contracts';
import { copyId } from './moved';
import { DEFAULT_TRAFFIC_FACTOR, estimateMinutesAt, isLondon, trafficMinutes, type Point } from '@/domain/route';
import { londonDate, londonParts, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { dayRoute, minutesGrid, pointsFor } from './geo';
import { roundsOf } from './rounds';
import { isFeatureOn } from './features';
import { PHOTO_EXT, validatePhotos, type Photo } from './install';
import { tidyPostcode } from './customers';
import { ADDRESS_REMOVED, ROUTE_STOP_RETENTION_DAYS } from '@/domain/retention';

export class RouteDayError extends Error {}
export const MAX_STOPS = 80;
export const NO_ACCESS_REASONS = [['no_answer', 'No answer'], ['card_left', 'Card left'], ['refused', 'Refused'], ['wrong_address', 'Wrong address'], ['other', 'Other']] as const;
export type NoAccessReason = (typeof NO_ACCESS_REASONS)[number][0];

const UUID = /^[0-9a-f-]{36}$/i;
const mustBeOn = (eng: Engineer) => { if (!isFeatureOn(eng, 'routeDay')) throw new RouteDayError('Route day is switched off'); };

/**
 * Save a new route day from a pasted list or file (`text`), or from the checked list the browser read (`stops`, which
 * is cleaned again here). Tenants' names and phone numbers are never saved. Returns it, or throws with a message for Gary.
 */
export async function createRouteDay(db: Db, eng: Engineer, input: { text?: string; stops?: unknown; startPostcode?: string | null; day?: string | null; title?: string | null; contractId?: string | null; jobType?: JobType | null }, clock: Clock): Promise<RouteDay> {
  mustBeOn(eng);
  const stops = input.stops !== undefined ? cleanStops(input.stops) : readList(input.text ?? '').stops;
  if (!stops.length) throw new RouteDayError('No addresses found – paste the message with the addresses in, or pick a CSV or text file.');
  if (stops.length > MAX_STOPS) throw new RouteDayError(`That’s ${stops.length} addresses – the most for one day is ${MAX_STOPS}.`);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(input.day ?? '') ? input.day! : londonDate(clock.now());
  const start = tidyPostcode(input.startPostcode) ?? tidyPostcode(eng.basePostcode) ?? eng.basePostcode;
  const contract = input.contractId ? await getContract(db, eng, input.contractId) : null;
  if (input.contractId && !contract) throw new RouteDayError('That contract isn’t there any more – pick another');
  const fallback: JobType = JOB_TYPES.some(([t]) => t === input.jobType) ? input.jobType! : 'lgsr';
  return withTenant(db, eng.id, async (tx) => {
    const [d] = await tx.insert(routeDays).values({ engineerId: eng.id, contractId: contract?.id ?? null, day, title: cleanTitle(input.title) || contract?.name || '', startPostcode: start, createdAt: clock.now() }).returning();
    await tx.insert(routeStops).values(stops.map((s, i) => ({ engineerId: eng.id, dayId: d.id, position: i, ref: s.ref?.slice(0, 40) ?? null, address: s.address.slice(0, 200), postcode: s.postcode, slot: s.slot, jobType: s.jobType ?? fallback })));
    return d;
  });
}

export async function listRouteDays(db: Db, eng: Engineer, limit = 10): Promise<(RouteDay & { stops: number; left: number })[]> {
  if (!isFeatureOn(eng, 'routeDay')) return [];
  return withTenant(db, eng.id, async (tx) => {
    const days = await tx.select().from(routeDays).orderBy(desc(routeDays.day), desc(routeDays.createdAt)).limit(limit);
    const counts = await tx.select({ dayId: routeStops.dayId, n: sql<number>`count(*)::int`, left: sql<number>`count(*) filter (where ${routeStops.status} in ('todo','later'))::int` }).from(routeStops).groupBy(routeStops.dayId);
    // Stops moved to a later day with "Finish early" aren't still to go on this one.
    const undone = days.length ? await tx.select({ id: routeStops.id, dayId: routeStops.dayId }).from(routeStops).where(and(inArray(routeStops.dayId, days.map((d) => d.id)), inArray(routeStops.status, ['todo', 'later']))) : [];
    const copies = undone.length ? new Set((await tx.select({ id: routeStops.id }).from(routeStops).where(inArray(routeStops.id, undone.map((s) => copyId(s.id))))).map((r) => r.id)) : new Set<string>();
    const movedFrom = (dayId: string) => undone.filter((s) => s.dayId === dayId && copies.has(copyId(s.id))).length;
    return days.map((d) => ({ ...d, stops: counts.find((c) => c.dayId === d.id)?.n ?? 0, left: (counts.find((c) => c.dayId === d.id)?.left ?? 0) - movedFrom(d.id) }));
  });
}

async function load(db: Db, eng: Engineer, dayId: string): Promise<{ day: RouteDay; stops: RouteStop[] } | null> {
  if (!UUID.test(dayId)) return null;
  return withTenant(db, eng.id, async (tx) => {
    const [day] = await tx.select().from(routeDays).where(eq(routeDays.id, dayId));
    if (!day) return null;
    return { day, stops: await tx.select().from(routeStops).where(eq(routeStops.dayId, dayId)).orderBy(asc(routeStops.position)) };
  });
}

export interface RunStop extends RouteStop { point: Point | null; plan: PlannedStop | null; n: number | null; chance: boolean }
export interface RunView {
  day: RouteDay;
  stops: RunStop[];
  /** Still to do, in the suggested order (Later ones last). */
  order: RunStop[];
  next: RunStop | null;
  /** PMs worth a knock on the way (mornings only). */
  chance: RunStop[];
  done: RunStop[];
  here: Point | null;
  counts: { total: number; done: number; noAccess: number; left: number; amLeft: number; pmLeft: number };
  /** Minutes after midnight, London (9am when planning outside the working day). */
  now: number;
  /** Planned as if starting at 9am (another day, or after 6pm). */
  fromNine: boolean;
  /** The map line: along the roads, or straight between pins when there's no road data. */
  line: { coords: [number, number][]; road: boolean } | null;
  /** Drive times are straight-line estimates (no road data). */
  estimated: boolean;
}

/** The day as Gary works it: where he is, the next stop, the rest in order with times, and what's finished. */
export async function runView(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer, dayId: string, clock: Clock): Promise<RunView | null> {
  if (!isFeatureOn(eng, 'routeDay')) return null;
  const found = await load(db, eng, dayId);
  if (!found) return null;
  const { day, stops } = found;
  const pts = await pointsFor(db, p, [day.startPostcode, ...stops.flatMap((s) => (s.postcode ? [s.postcode] : []))]);
  const pointOf = (pc: string | null) => (pc ? pts.get(tidyPostcode(pc) ?? pc) ?? pts.get(pc) ?? null : null);
  const london = isLondon(day.startPostcode);
  const traffic = roundsOf(eng).trafficFactor ?? DEFAULT_TRAFFIC_FACTOR;
  // Road minutes between every pair of open stops (one OpenRouteService call, then cached), with London traffic
  // added; straight-line estimates when there's no road data. Road times know about the Thames and its bridges.
  const keyOf = (pt: Point) => `${pt.lat},${pt.lng}`;
  const nodes = new Map<string, { postcode: string; point: Point }>();
  const addNode = (pc: string | null) => { const pt = pointOf(pc); if (pc && pt && !nodes.has(keyOf(pt))) nodes.set(keyOf(pt), { postcode: tidyPostcode(pc) ?? pc, point: pt }); };
  addNode(day.startPostcode);
  for (const s of stops) addNode(s.postcode);
  const list = [...nodes.values()];
  const index = new Map(list.map((n, i) => [keyOf(n.point), i]));
  const { grid, estimated: roadless } = list.length > 1 ? await minutesGrid(db, p, list) : { grid: [] as (number | null)[][], estimated: true };
  const minutes = (a: Point, b: Point) => {
    const i = index.get(keyOf(a)), j = index.get(keyOf(b));
    const m = i !== undefined && j !== undefined && i !== j ? grid[i]?.[j] : null;
    return trafficMinutes(typeof m === 'number' ? m : estimateMinutesAt(a, b, london), london, traffic);
  };

  const finished = stops.filter((s) => s.status === 'done' || s.status === 'no_access').sort((a, b) => (a.finishedAt?.getTime() ?? 0) - (b.finishedAt?.getTime() ?? 0));
  const lastWithPoint = [...finished].reverse().find((s) => pointOf(s.postcode));
  const here = lastWithPoint ? pointOf(lastWithPoint.postcode) : pointOf(day.startPostcode);
  // Before the day it's planned from 9am; on the day from now; a past day as if it were the end of the day.
  const today = londonDate(clock.now());
  // Outside the working day (before 9am, or from 6pm when it's too late to matter) it's planned from 9am.
  const clockNow = londonParts(clock.now()).minutes;
  const afterHours = day.day !== today || clockNow >= SLOT_HOURS.pm.to;
  const now = day.day === today && !afterHours ? clockNow : SLOT_HOURS.am.from;

  const asPlan = (s: RouteStop): PlanStop => ({ id: s.id, slot: s.slot, point: pointOf(s.postcode) });
  const todo = stops.filter((s) => s.status === 'todo');
  const later = stops.filter((s) => s.status === 'later');
  const plan = planRest(here, todo.map(asPlan), now, minutes);
  const lastPlanned = [...plan].reverse().map((x) => pointOf(stops.find((s) => s.id === x.id)!.postcode)).find(Boolean) ?? here;
  const endAt = plan.length ? plan[plan.length - 1].eta + 15 : now;
  const laterPlan = planRest(lastPlanned, later.map(asPlan), Math.max(now, endAt), minutes);
  const planned = new Map([...plan, ...laterPlan].map((x) => [x.id, x]));
  const order = [...plan, ...laterPlan].map((x) => x.id);
  const nextId = order[0] ?? null;
  const nextPoint = nextId ? pointOf(stops.find((s) => s.id === nextId)!.postcode) : null;
  const chanceIds = new Set(now < 13 * 60 ? chanceIt(here, nextPoint, todo.filter((s) => s.slot === 'pm' && s.id !== nextId).map(asPlan), minutes) : []);

  // The map line: the road route from here through the rest in order (one call per new order, then cached).
  const ordered = [here ? { postcode: tidyPostcode(lastWithPoint?.postcode ?? day.startPostcode) ?? day.startPostcode, point: here } : null,
    ...order.map((id) => stops.find((s) => s.id === id)!).map((s) => (pointOf(s.postcode) ? { postcode: tidyPostcode(s.postcode) ?? s.postcode!, point: pointOf(s.postcode)! } : null))].filter((x): x is { postcode: string; point: Point } => !!x);
  const road = ordered.length > 1 ? await dayRoute(db, p, ordered) : null;
  const line = ordered.length > 1 ? { coords: road ? road.line : ordered.map((o) => [o.point.lng, o.point.lat] as [number, number]), road: !!road } : null;

  const run: RunStop[] = stops.map((s) => ({ ...s, point: pointOf(s.postcode), plan: planned.get(s.id) ?? null, n: order.indexOf(s.id) >= 0 ? order.indexOf(s.id) + 1 : null, chance: chanceIds.has(s.id) }));
  const byId = new Map(run.map((s) => [s.id, s]));
  const open = run.filter((s) => s.status === 'todo' || s.status === 'later');
  return {
    day, stops: run,
    order: order.map((id) => byId.get(id)!),
    next: nextId ? byId.get(nextId)! : null,
    chance: [...chanceIds].map((id) => byId.get(id)!),
    done: finished.map((s) => byId.get(s.id)!).reverse(),
    here,
    counts: {
      total: stops.length, done: stops.filter((s) => s.status === 'done').length, noAccess: stops.filter((s) => s.status === 'no_access').length,
      left: open.length, amLeft: open.filter((s) => s.slot === 'am').length, pmLeft: open.filter((s) => s.slot === 'pm').length,
    },
    now,
    fromNine: afterHours,
    line,
    estimated: roadless,
  };
}

export async function getStop(db: Db, eng: Engineer, stopId: string): Promise<RouteStop | null> {
  if (!UUID.test(stopId) || !isFeatureOn(eng, 'routeDay')) return null;
  const [s] = await withTenant(db, eng.id, (tx) => tx.select().from(routeStops).where(eq(routeStops.id, stopId)));
  return s ?? null;
}

/** The day the list this stop is on is for. */
export async function stopDay(db: Db, eng: Engineer, stopId: string): Promise<string | null> {
  const [r] = await withTenant(db, eng.id, (tx) => tx.select({ day: routeDays.day }).from(routeStops).innerJoin(routeDays, eq(routeStops.dayId, routeDays.id)).where(eq(routeStops.id, stopId)));
  return r?.day ?? null;
}

/** Finish a stop: done, no access (reason, note, photos) or later. `todo` puts it back. */
export async function markStop(db: Db, p: Pick<Providers, 'files'>, eng: Engineer, stopId: string, input: { status: RouteStop['status']; reason?: string | null; note?: string | null; photos?: Photo[] }, clock: Clock): Promise<RouteStop> {
  mustBeOn(eng);
  const stop = await getStop(db, eng, stopId);
  if (!stop) throw new RouteDayError('Stop not found');
  if (!['todo', 'done', 'no_access', 'later'].includes(input.status)) throw new RouteDayError('Pick what happened');
  const reason = input.status === 'no_access' ? (NO_ACCESS_REASONS.some(([k]) => k === input.reason) ? input.reason! : 'no_answer') : null;
  let keys = stop.photoKeys;
  if (input.photos?.length) {
    let real: Photo[];
    try { real = validatePhotos(input.photos, stop.photoKeys.length); } catch (e) { throw new RouteDayError((e as Error).message); }
    for (const ph of real) {
      const key = `${eng.id}/route/${stop.id}/${crypto.randomUUID()}.${PHOTO_EXT[ph.type] ?? 'img'}`;
      await p.files.put(key, ph.data, ph.type);
      keys = [...keys, key];
    }
  }
  const finished = input.status === 'done' || input.status === 'no_access';
  // CW: a stop on a contract's list is priced as it's finished, at that contract's rates on the day.
  const [day] = await withTenant(db, eng.id, (tx) => tx.select({ contractId: routeDays.contractId }).from(routeDays).where(eq(routeDays.id, stop.dayId)));
  const contract = day?.contractId ? await getContract(db, eng, day.contractId) : null;
  const payPence = contract ? stopPay(contract.rates, stop.jobType, input.status) : null;
  const [row] = await withTenant(db, eng.id, (tx) => tx.update(routeStops).set({
    payPence,
    status: input.status, reason, note: input.note === undefined ? stop.note : input.note?.trim().slice(0, 500) || null, photoKeys: keys, // Adding a reason or photo later keeps the time he was at the door.
    finishedAt: finished ? (stop.status === input.status && stop.finishedAt) || clock.now() : null,
  }).where(and(eq(routeStops.id, stopId), eq(routeStops.engineerId, eng.id))).returning());
  return row;
}

const csvCell = (v: string | number | null | undefined) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const RESULT: Record<RouteStop['status'], string> = { todo: 'Not done', later: 'Not done', done: 'Done', no_access: 'No access' };

/** The day's results as CSV, to send back to whoever sent the list. */
export async function routeDayCsv(db: Db, eng: Engineer, dayId: string): Promise<{ name: string; csv: string } | null> {
  if (!isFeatureOn(eng, 'routeDay')) return null;
  const found = await load(db, eng, dayId);
  if (!found) return null;
  const head = ['Ref', 'Address', 'Postcode', 'Slot', 'Job', 'Result', 'Reason', 'Note', 'Time', 'Photos'];
  const rows = found.stops.map((s) => [s.ref, s.address, s.postcode, s.slot.toUpperCase(), JOB_TYPES.find(([t]) => t === s.jobType)?.[1] ?? '', RESULT[s.status], NO_ACCESS_REASONS.find(([k]) => k === s.reason)?.[1] ?? '', s.note, s.finishedAt ? `${londonDate(s.finishedAt)} ${String(Math.floor(londonParts(s.finishedAt).minutes / 60)).padStart(2, '0')}:${String(londonParts(s.finishedAt).minutes % 60).padStart(2, '0')}` : '', s.address === ADDRESS_REMOVED ? '' : s.photoKeys.length]);
  return { name: `route-${found.day.day}.csv`, csv: [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n' };
}

/** "Start this list again today": a fresh copy of an old day's stops, all to do (same order, slots and job numbers). */
export async function copyRouteDay(db: Db, eng: Engineer, dayId: string, clock: Clock): Promise<RouteDay> {
  mustBeOn(eng);
  const found = await load(db, eng, dayId);
  if (!found) throw new RouteDayError('List not found');
  if (found.stops.some((s) => s.address === ADDRESS_REMOVED)) throw new RouteDayError(`The addresses on that list were removed after ${ROUTE_STOP_RETENTION_DAYS} days – paste the list in again.`);
  // Lists saved before names were left out: don't carry a name into the new copy.
  const all = found.stops.map((s) => s.address);
  return withTenant(db, eng.id, async (tx) => {
    const [d] = await tx.insert(routeDays).values({ engineerId: eng.id, contractId: found.day.contractId, day: londonDate(clock.now()), title: found.day.title, startPostcode: found.day.startPostcode, createdAt: clock.now() }).returning();
    await tx.insert(routeStops).values(found.stops.map((s) => ({ engineerId: eng.id, dayId: d.id, position: s.position, ref: cleanRef(s.ref), address: tidyAddress(s.address, all).address || s.postcode || s.address, postcode: s.postcode, slot: s.slot, jobType: s.jobType })));
    return d;
  });
}
