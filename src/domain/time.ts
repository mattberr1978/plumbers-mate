import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import type { EngineerSettings } from './types';
import { callStatus, isWorkday, nextAnswerStart, promise } from './availability';

export const TZ = 'Europe/London';

export interface Clock { now(): Date }
export const systemClock: Clock = { now: () => new Date() };
export function fixedClock(iso: string | Date): Clock {
  const d = new Date(iso);
  return { now: () => new Date(d) };
}


/** Wall-clock parts in London. */
export function londonParts(now: Date) {
  const z = toZonedTime(now, TZ);
  return { year: z.getFullYear(), month: z.getMonth(), date: z.getDate(), day: z.getDay(), minutes: z.getHours() * 60 + z.getMinutes() };
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

/** '15:00' → '3pm', '15:30' → '3:30pm'. */
export function formatHour(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
}

/** What customers are promised, e.g. "after 3pm today" – see availability.promise. */
export function ackPhrase(now: Date, s: EngineerSettings): string {
  return promise(now, s);
}

/** Start of the next answering window after today; 24h later if no hours are set. */
export function nextWorkdayAt(now: Date, s: EngineerSettings): Date {
  return nextAnswerStart(now, s) ?? new Date(now.getTime() + 24 * 60 * 60 * 1000);
}

/** Does a call ring the engineer right now? */
export function isWithinAnsweringHours(now: Date, s: EngineerSettings): boolean {
  return callStatus(now, s).ringThrough;
}

function sameLondonDay(a: Date, b: Date): boolean {
  const x = londonParts(a);
  const y = londonParts(b);
  return x.year === y.year && x.month === y.month && x.date === y.date;
}

export function isDigestDue(now: Date, lastDigestAt: Date | null, s: EngineerSettings): boolean {
  const p = londonParts(now);
  if (!isWorkday(now, s)) return false;
  if (p.minutes < toMinutes(s.digestTime)) return false;
  return !lastDigestAt || !sameLondonDay(lastDigestAt, now);
}

/** 10:00 London time on the day after `now` (correct across the clock change). */
export function nextMorning10(now: Date): Date {
  const { year, month, date } = londonParts(now);
  const next = new Date(Date.UTC(year, month, date + 1));
  const ymd = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
  return fromZonedTime(`${ymd}T10:00:00`, TZ);
}

/** Today's date in London as YYYY-MM-DD. */
export function londonDate(now: Date): string {
  const p = londonParts(now);
  return `${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.date).padStart(2, '0')}`;
}

/** 18:00 London time on the day before a booking date (YYYY-MM-DD); correct across the clock change. */
export function reminderTime(bookedDate: string): Date {
  const [y, m, d] = bookedDate.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  return fromZonedTime(`${prev}T18:00:00`, TZ);
}
