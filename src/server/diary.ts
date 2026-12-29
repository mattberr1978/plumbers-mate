/**
 * N4: the Diary – the next two weeks, one entry per day with something on it. Days build up on their own (no fixed
 * service days): each says where its jobs are ("Lee & Eltham"), lists its jobs and visits in time order, plus any
 * list of addresses (Route day) for that date. Tapping a day opens its day page; tapping a job opens the job or visit.
 */
import { getContract } from './contracts';
import { isFeatureOn } from './features';
import type { Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { bookingDays } from '@/domain/booking';
import { BANK_HOLIDAYS } from '@/domain/rebook';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { listJobs, type JobRow } from './jobs';
import { listRouteDays } from './route-day';
import { roundsOf } from './rounds';

/** Assumed: the Diary shows two weeks; Find a date goes further. */
export const DIARY_DAYS = 14;

export interface DiaryDay {
  date: string;
  /** "Today", "Tomorrow" or "Tue 22 Dec". */
  label: string;
  /** Where the day's jobs are ("SE12 · SE9"), or null. */
  areas: string | null;
  /** Visits a day takes (Your days setting). */
  perDay: number;
  jobs: JobRow[];
  lists: { id: string; title: string; total: number; left: number; /** oneDay: the contractor's name, shown as the jobs' tag. */ tag?: string }[];
  /** oneDay: every job on the day, own and contract. */
  total?: number;
  /** A working day with nothing on it yet (shown as a slim "free" row to book into), or why it's off. */
  free?: 'free' | 'bank_holiday' | 'away';
}

const SLOT_ORDER: Record<string, string> = { allday: '08:00', morning: '09:00', afternoon: '13:00', evening: '17:00' };
const sortKey = (j: JobRow) => j.time ?? SLOT_ORDER[j.slot] ?? '12:00';

/** "SE12 · SE9": the postcode districts of the day's jobs, in time order, at most three – short enough for one line. */
export const areasOf = (jobs: { outcode: string | null }[]): string | null => {
  const codes = [...new Set(jobs.flatMap((j) => (j.outcode ? [j.outcode] : [])))];
  return codes.length ? codes.slice(0, 3).join(' · ') + (codes.length > 3 ? ' …' : '') : null;
};

export async function diaryDays(db: Db, _p: Pick<Providers, 'postcodes'>, eng: Engineer, clock: Clock, count = DIARY_DAYS): Promise<DiaryDay[]> {
  const days = bookingDays(clock.now(), count);
  const range = { from: days[0].value, to: days[days.length - 1].value };
  const [booked, pencilled, lists] = await Promise.all([
    listJobs(db, eng, clock, { range }),
    listJobs(db, eng, clock, { pencilled: true, range }),
    listRouteDays(db, eng, 60),
  ]);
  const one = isFeatureOn(eng, 'oneDay');
  const names = new Map<string, string>();
  if (one) for (const id of new Set(lists.flatMap((l) => (l.contractId ? [l.contractId] : [])))) names.set(id, (await getContract(db, eng, id))?.name ?? '');
  const perDay = roundsOf(eng).perDay;
  const out: DiaryDay[] = [];
  for (const [i, d] of days.entries()) {
    const jobs = [...(booked.find((x) => x.date === d.value)?.jobs ?? []), ...(pencilled.find((x) => x.date === d.value)?.jobs ?? [])]
      .sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    const dayLists = lists.filter((l) => l.day === d.value).map((l) => ({ id: l.id, title: l.title, total: l.stops, left: l.left, ...(one ? { tag: (l.contractId && names.get(l.contractId)) || l.title || 'Contract list' } : {}) }));
    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.label;
    if (!jobs.length && !dayLists.length) {
      // An empty working day is still shown – slim, so Gary can book straight into it. Days off aren't shown.
      const wd = new Date(`${d.value}T12:00:00Z`).getUTCDay();
      if (!(eng.settings.workdays ?? [1, 2, 3, 4, 5]).includes(wd)) continue;
      const why = BANK_HOLIDAYS.includes(d.value) ? 'bank_holiday' : eng.settings.away?.until && d.value < eng.settings.away.until ? 'away' : 'free';
      out.push({ date: d.value, label, areas: null, perDay, jobs: [], lists: [], free: why });
      continue;
    }
    out.push({ date: d.value, label, areas: areasOf(jobs), perDay, jobs, lists: dayLists, ...(one ? { total: jobs.length + dayLists.reduce((n, l) => n + l.total, 0) } : {}) });
  }
  return out;
}
