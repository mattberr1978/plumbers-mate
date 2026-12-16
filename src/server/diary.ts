/**
 * N4: the Diary – the next two weeks, one entry per day. A day is a service day (Gary's areas for that weekday, set
 * on Service days) or just a day. Each lists its jobs and visits in time order, plus any list of addresses (Route day)
 * for that date. Tapping a day opens its day page; tapping a job opens the job or the visit.
 */
import type { Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { bookingDays } from '@/domain/booking';
import { BANK_HOLIDAYS } from '@/domain/rebook';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { isFeatureOn } from './features';
import { listJobs, type JobRow } from './jobs';
import { listRouteDays } from './route-day';
import { roundsOf } from './rounds';

/** Assumed: the Diary shows two weeks; Find a date goes further. */
export const DIARY_DAYS = 14;

export interface DiaryDay {
  date: string;
  /** "Today", "Tomorrow" or "Tue 22 Dec". */
  label: string;
  /** Service day areas ("Lee & Eltham"), or null for a normal day. */
  service: string | null;
  /** Service visits a service day takes (Service days setting). */
  perDay: number;
  jobs: JobRow[];
  lists: { id: string; title: string; total: number; left: number }[];
}

const SLOT_ORDER: Record<string, string> = { allday: '08:00', morning: '09:00', afternoon: '13:00', evening: '17:00' };
const sortKey = (j: JobRow) => j.time ?? SLOT_ORDER[j.slot] ?? '12:00';
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** "Lee & Eltham" for the service areas Gary covers on that weekday, or null. */
export async function serviceAreasOn(p: Pick<Providers, 'postcodes'>, eng: Engineer, date: string, cache = new Map<string, string>()): Promise<string | null> {
  if (!isFeatureOn(eng, 'serviceRounds') || BANK_HOLIDAYS.includes(date)) return null;
  const outcodes = roundsOf(eng).areas.filter((a) => a.days.includes(weekday(date))).map((a) => a.outcode);
  if (!outcodes.length) return null;
  const names: string[] = [];
  for (const oc of outcodes) {
    if (!cache.has(oc)) cache.set(oc, (await p.postcodes.lookup(oc).catch(() => null))?.areaName ?? oc);
    const n = cache.get(oc)!;
    if (!names.includes(n)) names.push(n);
  }
  return names.join(' & ');
}

export async function diaryDays(db: Db, p: Pick<Providers, 'postcodes'>, eng: Engineer, clock: Clock, count = DIARY_DAYS): Promise<DiaryDay[]> {
  const days = bookingDays(clock.now(), count);
  const range = { from: days[0].value, to: days[days.length - 1].value };
  const [booked, pencilled, lists] = await Promise.all([
    listJobs(db, eng, clock, { range }),
    listJobs(db, eng, clock, { pencilled: true, range }),
    listRouteDays(db, eng, 60),
  ]);
  const cache = new Map<string, string>();
  const perDay = roundsOf(eng).perDay;
  const out: DiaryDay[] = [];
  for (const [i, d] of days.entries()) {
    const jobs = [...(booked.find((x) => x.date === d.value)?.jobs ?? []), ...(pencilled.find((x) => x.date === d.value)?.jobs ?? [])]
      .sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    const dayLists = lists.filter((l) => l.day === d.value).map((l) => ({ id: l.id, title: l.title, total: l.stops, left: l.left }));
    const service = await serviceAreasOn(p, eng, d.value, cache);
    if (!jobs.length && !dayLists.length && !service) continue;
    out.push({ date: d.value, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.label, service, perDay, jobs, lists: dayLists });
  }
  return out;
}
