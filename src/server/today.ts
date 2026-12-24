/**
 * Today – the first screen (todayHome flag). Both halves of the day in one read: the contractor's list (next stop,
 * or paste one in), the private callers waiting, and today's own booked jobs. Nothing here has its own rules:
 * the next stop comes from Route day, the callers' order from the Inbox, the jobs from the Diary.
 */
import { inArray, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { enquiries, routeStops, type Engineer } from '@/db/schema';
import type { BookingSlot } from '@/domain/booking';
import { groupInbox } from '@/domain/inbox-groups';
import { SLOT_HOURS, type Slot } from '@/domain/route-day';
import { londonDate, londonParts, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { isFeatureOn } from './features';
import { listInbox, type InboxRow } from './inbox';
import { listJobs, type JobRow } from './jobs';
import { listRouteDays, runView } from './route-day';
import { oneDayOn, oneDayView, type OneDayView } from './day-jobs';

/** On only with the five-tab layout, which it rearranges. */
export const todayHomeOn = (eng: Pick<Engineer, 'settings'>) => isFeatureOn(eng, 'todayHome') && isFeatureOn(eng, 'appLayout');

/** Where the app opens after logging in. */
export const appHome = (eng: Pick<Engineer, 'settings'> | null) => (eng && todayHomeOn(eng) ? '/inbox/today' : '/inbox');

/** Where a contract list's screens hang from: Today for today's list (todayHome), otherwise that Diary day. */
export function listHome(eng: Pick<Engineer, 'settings'>, day: string, today: string, label: string): { back: { href: string; label: string }; tab: 'today' | 'jobs' } {
  return todayHomeOn(eng) && day === today ? { back: { href: '/inbox/today', label: 'Today' }, tab: 'today' } : { back: { href: `/inbox/jobs/day/${day}`, label }, tab: 'jobs' };
}

/** Callers shown before "See all". */
export const FIRST_CALLERS = 3;

export interface ListSummary { id: string; title: string; total: number; done: number; noAccess: number; left: number; /** Null when the list isn't a contract's, or nothing has been earned. */ earnedPence: number | null }

export type ContractToday =
  | { state: 'none' }
  | (ListSummary & {
      state: 'going';
      address: string;
      slot: Slot;
      driveMinutes: number | null;
      amLeft: number;
      /** Minutes until 1pm, while there are AMs left to reach. */
      minutesToOne: number | null;
      others: ListSummary[];
    })
  | { state: 'finished'; lists: ListSummary[] };

export interface TodayCaller extends InboxRow { /** Our text to them went out. */ textedBack: boolean }

export interface TodayView {
  day: string;
  /** Gas smells, most pressing first – shown above everything. */
  gas: InboxRow[];
  /** Null when Route day is off: contract work isn't for this engineer. */
  contract: ContractToday | null;
  callers: { total: number; newCount: number; rows: TodayCaller[] };
  jobs: { day: string; count: number; next: JobRow | null } | null;
  /** oneDay: today's own and contract jobs as one list. */
  one: OneDayView | null;
}

export async function todayView(db: Db, p: Pick<Providers, 'geo' | 'postcodes'>, eng: Engineer, clock: Clock): Promise<TodayView> {
  const day = londonDate(clock.now());
  const [contract, callers, jobs, one] = await Promise.all([contractToday(db, p, eng, day, clock), callersToday(db, eng, clock), jobsToday(db, eng, day, clock), oneDayOn(eng) ? oneDayView(db, p, eng, day, clock) : null]);
  return { day, contract, ...callers, jobs, one };
}

async function contractToday(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer, day: string, clock: Clock): Promise<ContractToday | null> {
  if (!isFeatureOn(eng, 'routeDay')) return null;
  const days = (await listRouteDays(db, eng, 60)).filter((d) => d.day === day).reverse(); // first one in first
  if (!days.length) return { state: 'none' };
  const stats = await withTenant(db, eng.id, (tx) => tx.select({
    dayId: routeStops.dayId,
    done: sql<number>`count(*) filter (where ${routeStops.status} = 'done')::int`,
    noAccess: sql<number>`count(*) filter (where ${routeStops.status} = 'no_access')::int`,
    earned: sql<number>`coalesce(sum(${routeStops.payPence}), 0)::int`,
    last: sql<number | null>`extract(epoch from max(${routeStops.finishedAt}))::float8`,
  }).from(routeStops).where(inArray(routeStops.dayId, days.map((d) => d.id))).groupBy(routeStops.dayId));
  const lists = days.map((d) => {
    const s = stats.find((x) => x.dayId === d.id);
    return { summary: { id: d.id, title: d.title, total: d.stops, done: s?.done ?? 0, noAccess: s?.noAccess ?? 0, left: d.left, earnedPence: (d.contractId && s?.earned) || null } satisfies ListSummary, last: s?.last ?? 0 };
  });
  // The list he's on: the open one he last finished a stop on, or the first one in.
  const current = lists.filter((l) => l.summary.left > 0).sort((a, b) => b.last - a.last)[0]?.summary;
  const run = current ? await runView(db, p, eng, current.id, clock) : null;
  if (!current || !run?.next) return { state: 'finished', lists: lists.map((l) => l.summary) };
  const { next, counts } = run;
  const toOne = SLOT_HOURS.am.to - run.now;
  return {
    state: 'going', ...current,
    address: next.address, slot: next.slot, driveMinutes: next.plan?.legMinutes ?? null,
    amLeft: counts.amLeft,
    minutesToOne: counts.amLeft > 0 && !run.fromNine && toOne > 0 ? toOne : null,
    others: lists.map((l) => l.summary).filter((l) => l.id !== current.id),
  };
}

async function callersToday(db: Db, eng: Engineer, clock: Clock): Promise<Pick<TodayView, 'gas' | 'callers'>> {
  const rows = await listInbox(db, eng.id, clock, { withWaiting: true });
  const ordered = groupInbox(rows).filter((g) => g.key !== 'waiting').flatMap((g) => g.items);
  const isGas = (r: InboxRow) => r.flags.includes('gas_smell');
  const shown = ordered.filter((r) => !isGas(r) && !r.waiting).slice(0, FIRST_CALLERS);
  const acked = shown.length
    ? await withTenant(db, eng.id, (tx) => tx.select({ id: enquiries.id, ackSentAt: enquiries.ackSentAt }).from(enquiries).where(inArray(enquiries.id, shown.map((r) => r.id))))
    : [];
  // Counted the same way as on the list and the tally (callersWaiting).
  const open = rows.filter((r) => !r.waiting || isGas(r));
  return {
    gas: ordered.filter(isGas),
    callers: { total: open.length, newCount: open.filter((r) => r.isNew).length, rows: shown.map((r) => ({ ...r, textedBack: !!acked.find((a) => a.id === r.id)?.ackSentAt })) },
  };
}

/** When a job is over, in minutes after midnight: an hour after an exact time, or the end of its slot. */
const SLOT_END: Partial<Record<BookingSlot, number>> = { morning: 12 * 60, afternoon: 17 * 60, evening: 21 * 60 };
const endsAt = (j: JobRow) => {
  if (!j.time) return SLOT_END[j.slot] ?? 24 * 60;
  const [h, m] = j.time.split(':').map(Number);
  return h * 60 + m + 60;
};

async function jobsToday(db: Db, eng: Engineer, day: string, clock: Clock): Promise<TodayView['jobs']> {
  const jobs = (await listJobs(db, eng, clock, { range: { from: day, to: day } })).flatMap((d) => d.jobs);
  if (!jobs.length) return null;
  const now = londonParts(clock.now()).minutes;
  return { day, count: jobs.length, next: jobs.find((j) => endsAt(j) > now) ?? null };
}
