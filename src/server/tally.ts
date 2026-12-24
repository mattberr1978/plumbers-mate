/**
 * End-of-day tally (feature dayTally): the day's totals, moving what wasn't reached to the next working day, and the
 * private callers still waiting. The original list always keeps its undone stops as not done; moving makes copies.
 */
import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { enquiries, routeDays, routeStops, type Contract, type Engineer, type RouteDay, type RouteStop } from '@/db/schema';
import { stopPay, weekStart } from '@/domain/contract-pay';
import { groupInbox } from '@/domain/inbox-groups';
import { BANK_HOLIDAYS, addDays } from '@/domain/rebook';
import { buildTally, hasRates, type Tally } from '@/domain/tally';
import { londonDate, type Clock } from '@/domain/time';
import type { EngineerSettings } from '@/domain/types';
import { getContract } from './contracts';
import { isFeatureOn } from './features';
import { listInbox, type InboxRow } from './inbox';
import { MAX_STOPS, NO_ACCESS_REASONS, RouteDayError } from './route-day';

export const tallyOn = (eng: Engineer) => isFeatureOn(eng, 'dayTally') && isFeatureOn(eng, 'routeDay');
const UUID = /^[0-9a-f-]{36}$/i;
type Tx = Parameters<Parameters<typeof withTenant>[2]>[0];

async function load(tx: Tx, dayId: string): Promise<{ day: RouteDay; stops: RouteStop[] } | null> {
  const [day] = await tx.select().from(routeDays).where(eq(routeDays.id, dayId));
  if (!day) return null;
  return { day, stops: await tx.select().from(routeStops).where(eq(routeStops.dayId, dayId)).orderBy(asc(routeStops.position)) };
}

const isOpen = (s: Pick<RouteStop, 'status'>) => s.status === 'todo' || s.status === 'later';

/**
 * A copy's id is worked out from the stop it came from, so moving the same stop twice (a double tap, or two phones)
 * can't make two copies, and we can always find where a stop went.
 */
function copyId(from: string): string {
  const h = createHash('sha256').update(`moved:${from}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** The next day he works after this list's day, never in the past: his workdays, not bank holidays, not while away. */
export function nextWorkingDay(listDay: string, today: string, s: Pick<EngineerSettings, 'workdays' | 'away'>): string {
  const works = (d: string) => (s.workdays.length ? s.workdays : [1, 2, 3, 4, 5]).includes(new Date(`${d}T12:00:00Z`).getUTCDay()) && !BANK_HOLIDAYS.includes(d) && !(s.away && d < s.away.until);
  let d = listDay < today ? today : addDays(listDay, 1);
  for (let i = 0; i < 366 && !works(d); i++) d = addDays(d, 1);
  return d;
}

export interface Moved { dayId: string; day: string; count: number }

/** Where these stops were moved to, by the original stop's id. */
async function copiesOf(tx: Tx, stops: Pick<RouteStop, 'id'>[]): Promise<Map<string, { dayId: string; day: string }>> {
  if (!stops.length) return new Map();
  const from = new Map(stops.map((s) => [copyId(s.id), s.id]));
  const rows = await tx.select({ id: routeStops.id, dayId: routeStops.dayId, day: routeDays.day }).from(routeStops)
    .innerJoin(routeDays, eq(routeStops.dayId, routeDays.id)).where(inArray(routeStops.id, [...from.keys()]));
  return new Map(rows.map((r) => [from.get(r.id)!, { dayId: r.dayId, day: r.day }]));
}

const summary = (copies: Map<string, { dayId: string; day: string }>): Moved | null => {
  const last = [...copies.values()].sort((a, b) => b.day.localeCompare(a.day))[0];
  return last ? { ...last, count: copies.size } : null;
};

/** The undone stops on this list that have been moved on, or null. */
export async function movedOn(db: Db, eng: Engineer, stops: RouteStop[]): Promise<Moved | null> {
  if (!tallyOn(eng)) return null;
  return withTenant(db, eng.id, async (tx) => summary(await copiesOf(tx, stops.filter(isOpen))));
}

export interface DayTally { tally: Tally; day: RouteDay; contract: Contract | null; moved: Moved | null; /** Undone and not moved yet. */ toMove: number; moveTo: string }

export async function getTally(db: Db, eng: Engineer, dayId: string, clock: Clock): Promise<DayTally | null> {
  if (!tallyOn(eng) || !UUID.test(dayId)) return null;
  const found = await withTenant(db, eng.id, async (tx) => {
    const f = await load(tx, dayId);
    return f && { ...f, copies: await copiesOf(tx, f.stops.filter(isOpen)) };
  });
  if (!found) return null;
  const { day, stops, copies } = found;
  const contract = await getContract(db, eng, day.contractId);
  const tally = buildTally({
    day: day.day, title: day.title, contract,
    stops: stops.map((s) => ({ ...s, reason: s.status === 'no_access' ? NO_ACCESS_REASONS.find(([k]) => k === s.reason)?.[1] ?? null : null })),
  });
  return { tally, day, contract, moved: summary(copies), toMove: tally.notDone.length - copies.size, moveTo: nextWorkingDay(day.day, londonDate(clock.now()), eng.settings) };
}

/**
 * "Finish early": copy what wasn't reached onto the next working day's list – the one already there for the same
 * contract if it has room, or a new one. Safe to run twice. The original's stops stay as they were: not done.
 */
export async function moveUndone(db: Db, eng: Engineer, dayId: string, clock: Clock): Promise<Moved | null> {
  if (!tallyOn(eng)) throw new RouteDayError('The end-of-day tally is switched off');
  if (!UUID.test(dayId)) throw new RouteDayError('List not found');
  return withTenant(db, eng.id, async (tx) => {
    const found = await load(tx, dayId);
    if (!found) throw new RouteDayError('List not found');
    const { day, stops } = found;
    const open = stops.filter(isOpen);
    const already = await copiesOf(tx, open);
    const left = open.filter((s) => !already.has(s.id));
    if (left.length) {
      const target = nextWorkingDay(day.day, londonDate(clock.now()), eng.settings);
      const same = await tx.select().from(routeDays).where(and(eq(routeDays.day, target),
        day.contractId ? eq(routeDays.contractId, day.contractId) : and(isNull(routeDays.contractId), eq(routeDays.title, day.title)))).orderBy(asc(routeDays.createdAt));
      const onIt = same.length ? await tx.select({ dayId: routeStops.dayId, position: routeStops.position }).from(routeStops).where(inArray(routeStops.dayId, same.map((d) => d.id))) : [];
      const room = same.find((d) => onIt.filter((s) => s.dayId === d.id).length + left.length <= MAX_STOPS);
      const toId = room?.id ?? copyId(`${day.id}:${target}`);
      if (!room) await tx.insert(routeDays).values({ id: toId, engineerId: eng.id, contractId: day.contractId, day: target, title: day.title, startPostcode: day.startPostcode, createdAt: clock.now() }).onConflictDoNothing();
      const from = 1 + Math.max(-1, ...onIt.filter((s) => s.dayId === toId).map((s) => s.position));
      await tx.insert(routeStops).values(left.map((s, i) => ({ id: copyId(s.id), engineerId: eng.id, dayId: toId, position: from + i, ref: s.ref, address: s.address, postcode: s.postcode, slot: s.slot, jobType: s.jobType, note: s.note }))).onConflictDoNothing();
    }
    return summary(await copiesOf(tx, open));
  });
}

/** Take the untouched copies of these stops off the later list; a list that only existed for them goes too. */
async function dropCopies(tx: Tx, dayId: string, stopIds: string[]): Promise<void> {
  if (!stopIds.length) return;
  const gone = await tx.delete(routeStops).where(and(inArray(routeStops.id, stopIds.map(copyId)), or(eq(routeStops.status, 'todo'), eq(routeStops.status, 'later')))).returning({ dayId: routeStops.dayId });
  for (const id of new Set(gone.map((g) => g.dayId))) {
    const [d] = await tx.select({ day: routeDays.day }).from(routeDays).where(eq(routeDays.id, id));
    const [left] = await tx.select({ id: routeStops.id }).from(routeStops).where(eq(routeStops.dayId, id)).limit(1);
    if (d && !left && id === copyId(`${dayId}:${d.day}`)) await tx.delete(routeDays).where(eq(routeDays.id, id));
  }
}

/** Undo "Finish early". Copies already finished on the later list are left alone. */
export async function undoMove(db: Db, eng: Engineer, dayId: string): Promise<void> {
  if (!tallyOn(eng) || !UUID.test(dayId)) return;
  await withTenant(db, eng.id, async (tx) => {
    const found = await load(tx, dayId);
    if (found) await dropCopies(tx, dayId, found.stops.map((s) => s.id));
  });
}

/** A moved stop got finished on its own list after all, so nobody drives there again. */
export async function dropMovedCopy(db: Db, eng: Engineer, stop: Pick<RouteStop, 'id' | 'dayId'>): Promise<void> {
  if (!tallyOn(eng)) return;
  await withTenant(db, eng.id, (tx) => dropCopies(tx, stop.dayId, [stop.id]));
}

/** Rates typed in for the first time: price the visits already finished, so the tally and the pay weeks agree. */
export async function priceFinished(db: Db, eng: Engineer, contract: Contract): Promise<void> {
  if (!tallyOn(eng) || !hasRates(contract.rates)) return;
  await withTenant(db, eng.id, async (tx) => {
    const rows = await tx.select({ id: routeStops.id, jobType: routeStops.jobType, status: routeStops.status }).from(routeStops)
      .innerJoin(routeDays, eq(routeStops.dayId, routeDays.id))
      .where(and(eq(routeDays.contractId, contract.id), inArray(routeStops.status, ['done', 'no_access'])));
    const byPay = new Map<number, string[]>();
    for (const r of rows) { const pay = stopPay(contract.rates, r.jobType, r.status) ?? 0; byPay.set(pay, [...(byPay.get(pay) ?? []), r.id]); }
    for (const [payPence, ids] of byPay) await tx.update(routeStops).set({ payPence }).where(inArray(routeStops.id, ids));
  });
}

/** A contract's lists by the Monday of their week, for the links on the contract page. */
export async function listsByWeek(db: Db, eng: Engineer, contractId: string): Promise<Map<string, { id: string; day: string }[]>> {
  const out = new Map<string, { id: string; day: string }[]>();
  if (!tallyOn(eng) || !UUID.test(contractId)) return out;
  const rows = await withTenant(db, eng.id, (tx) => tx.select({ id: routeDays.id, day: routeDays.day }).from(routeDays).where(eq(routeDays.contractId, contractId)).orderBy(asc(routeDays.day), asc(routeDays.createdAt)));
  for (const r of rows) { const w = weekStart(r.day); out.set(w, [...(out.get(w) ?? []), r]); }
  return out;
}

export interface Waiting { count: number; gas: boolean; top: (InboxRow & { phone: string | null })[] }

/** His own customers still to call back, in the Inbox's order (gas smell first), with numbers for the first few. */
export async function callersWaiting(db: Db, eng: Engineer, clock: Clock, first = 0): Promise<Waiting> {
  const rows = groupInbox(await listInbox(db, eng.id, clock, { withWaiting: true })).filter((g) => g.key !== 'waiting').flatMap((g) => g.items);
  const top = rows.slice(0, first);
  const phones = top.length ? await withTenant(db, eng.id, (tx) => tx.select({ id: enquiries.id, phone: enquiries.customerPhone }).from(enquiries).where(inArray(enquiries.id, top.map((r) => r.id)))) : [];
  return { count: rows.length, gas: rows.some((r) => r.flags.includes('gas_smell')), top: top.map((r) => ({ ...r, phone: phones.find((p) => p.id === r.id)?.phone ?? null })) };
}
