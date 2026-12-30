/**
 * One day, one list of jobs (oneDay flag). Gary's own booked jobs and the jobs off a contractor's list are the same
 * thing to him – places to be today – so they're shown together in the order he'll reach them. Each carries a tag:
 * "Private" or the contractor's name. Nothing new is stored: own jobs come from the Diary, contract jobs from Route day.
 */
import { eq } from 'drizzle-orm';
import { withTenant, type Db } from '@/db/client';
import { routeDays, type Engineer } from '@/db/schema';
import { SLOT_HOURS, JOB_TYPES, clockText } from '@/domain/route-day';
import { directionsLink } from '@/domain/phone-apps';
import type { Point } from '@/domain/route';
import { londonDate, londonParts, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { getContract } from './contracts';
import { isFeatureOn } from './features';
import { roundDay } from './round-day';
import { listRouteDays, runView } from './route-day';

export const oneDayOn = (eng: Pick<Engineer, 'settings'>) => isFeatureOn(eng, 'oneDay');

export const PRIVATE_TAG = 'Private';

export interface DayJob {
  key: string;
  kind: 'private' | 'contract';
  /** "Private", or the contractor's name ("Meridian Heating"). */
  tag: string;
  /** The customer's name for an own job; the address for a contract job (no tenant names are kept). */
  title: string;
  /** Time, place and what the job is, on one line. */
  sub: string;
  href: string;
  address: string;
  directionsUrl: string;
  done: boolean;
  noAccess: boolean;
  /** Minutes after midnight he's expected there – what the day is sorted by. */
  at: number;
  /** AM / PM for contract jobs. */
  slot: 'am' | 'pm' | 'any' | null;
  /** Minutes' drive from the job before, when known. */
  driveMinutes: number | null;
  point: Point | null;
}

export interface ContractOnDay { id: string; name: string; total: number; done: number; noAccess: number; left: number; earnedPence: number | null }

export interface OneDayView {
  date: string;
  jobs: DayJob[];
  /** The first job not finished yet, in order. */
  next: DayJob | null;
  counts: { total: number; done: number; noAccess: number; left: number };
  /** One line per contractor list on the day – for its tally and "Copy for the portal". */
  contracts: ContractOnDay[];
  /** Contract AMs still to reach, and (today, before 1pm) how long is left to reach them. */
  amLeft: number;
  minutesToOne: number | null;
}

const SLOT_START: Record<string, number> = { allday: 8 * 60, morning: 9 * 60, afternoon: 13 * 60, evening: 17 * 60 };

/** "9am", "11:15am", "Morning" → minutes after midnight (noon when it can't tell). */
export function minutesOf(time: string | null): number {
  if (!time) return 12 * 60;
  const m = time.toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/);
  if (m) return ((Number(m[1]) % 12) + (m[3] === 'pm' ? 12 : 0)) * 60 + Number(m[2] ?? 0);
  const word = time.toLowerCase().replace(/\s+/g, '');
  return SLOT_START[word === 'allday' ? 'allday' : word] ?? 12 * 60;
}

const jobWord = (t: string) => JOB_TYPES.find(([v]) => v === t)?.[1] ?? 'Job';
const firstLine = (a: string) => { const p = a.split(',').map((x) => x.trim()); return /^(flat|apartment|unit)\b/i.test(p[0]) && p[1] ? `${p[0]}, ${p[1]}` : p[0]; };

export async function oneDayView(db: Db, p: Pick<Providers, 'geo' | 'postcodes'>, eng: Engineer, date: string, clock: Clock): Promise<OneDayView> {
  const today = londonDate(clock.now());
  const own: DayJob[] = (isFeatureOn(eng, 'bookIt') || isFeatureOn(eng, 'serviceRounds'))
    ? (await roundDay(db, p, eng, date, clock)).stops.map((s) => ({
      key: `b-${s.bookingId}`, kind: 'private', tag: PRIVATE_TAG, title: s.name,
      sub: [s.many, s.time, firstLine(s.address) || s.postcode].filter(Boolean).join(' · '),
      href: s.href, address: s.address, directionsUrl: s.directionsUrl, done: s.done, noAccess: false,
      at: minutesOf(s.time), slot: null, driveMinutes: s.legMinutes, point: s.point,
    }))
    : [];

  const contracts: ContractOnDay[] = [];
  const theirs: DayJob[] = [];
  let amLeft = 0;
  let minutesToOne: number | null = null;
  if (isFeatureOn(eng, 'routeDay')) {
    for (const d of (await listRouteDays(db, eng, 60)).filter((x) => x.day === date).reverse()) {
      const run = await runView(db, p, eng, d.id, clock);
      if (!run) continue;
      const contract = await getContract(db, eng, d.contractId);
      const tag = contract?.name ?? (d.title || 'Contract list');
      contracts.push({ id: d.id, name: tag, total: run.counts.total, done: run.counts.done, noAccess: run.counts.noAccess, left: run.counts.left, earnedPence: contract ? run.stops.reduce((n, s) => n + (s.payPence ?? 0), 0) || null : null });
      amLeft += run.counts.amLeft;
      if (date === today && run.counts.amLeft > 0 && !run.fromNine && SLOT_HOURS.am.to > run.now) minutesToOne = SLOT_HOURS.am.to - run.now;
      for (const s of run.stops) {
        const finished = s.status === 'done' || s.status === 'no_access';
        const at = s.plan?.eta ?? (finished && s.finishedAt ? londonParts(s.finishedAt).minutes : SLOT_HOURS[s.slot].from + s.position);
        const when = [s.slot === 'any' ? null : s.slot.toUpperCase(), !finished && s.plan ? `about ${clockText(s.plan.eta)}` : null].filter(Boolean).join(' · ');
        theirs.push({
          key: `s-${s.id}`, kind: 'contract', tag, title: firstLine(s.address),
          sub: [when, jobWord(s.jobType), s.ref && `Job ${s.ref}`].filter(Boolean).join(' · '),
          href: `/inbox/route/${d.id}/stop/${s.id}`, address: s.address, directionsUrl: directionsLink(s.address),
          done: s.status === 'done', noAccess: s.status === 'no_access', at, slot: s.slot, driveMinutes: s.plan?.legMinutes ?? null, point: s.point,
        });
      }
    }
  }

  // Finished jobs first (in the order they were done), then what's left in the order he'll get to it.
  const finished = (j: DayJob) => j.done || j.noAccess;
  const jobs = [...own, ...theirs].sort((a, b) => Number(finished(b)) - Number(finished(a)) || a.at - b.at);
  const done = jobs.filter((j) => j.done).length;
  const noAccess = jobs.filter((j) => j.noAccess).length;
  return {
    date, jobs, next: jobs.find((j) => !finished(j)) ?? null,
    counts: { total: jobs.length, done, noAccess, left: jobs.length - done - noAccess },
    contracts, amLeft, minutesToOne,
  };
}

/** For a contract job's own page: its day and whose job it is. */
export async function stopContext(db: Db, eng: Engineer, dayId: string): Promise<{ day: string; tag: string } | null> {
  const [d] = await withTenant(db, eng.id, (tx) => tx.select().from(routeDays).where(eq(routeDays.id, dayId)));
  if (!d) return null;
  return { day: d.day, tag: (await getContract(db, eng, d.contractId))?.name ?? (d.title || 'Contract list') };
}
