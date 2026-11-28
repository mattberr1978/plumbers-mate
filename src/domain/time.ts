import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import type { EngineerSettings } from './types';

export const TZ = 'Europe/London';

export interface Clock { now(): Date }
export const systemClock: Clock = { now: () => new Date() };
export function fixedClock(iso: string | Date): Clock {
  const d = new Date(iso);
  return { now: () => new Date(d) };
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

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

/** e.g. "after 3pm today", "tomorrow after 3pm", "on Monday after 3pm". */
export function ackPhrase(now: Date, s: EngineerSettings): string {
  const p = londonParts(now);
  const at = formatHour(s.callbackFrom);
  if (s.workdays.includes(p.day) && p.minutes < toMinutes(s.callbackFrom)) return `after ${at} today`;
  for (let i = 1; i <= 7; i++) {
    const day = (p.day + i) % 7;
    if (s.workdays.includes(day)) return i === 1 ? `tomorrow after ${at}` : `on ${DAY_NAMES[day]} after ${at}`;
  }
  return `as soon as possible`;
}

/** The next London workday instant at `callbackFrom`, strictly after today. */
export function nextWorkdayAt(now: Date, s: EngineerSettings): Date {
  const p = londonParts(now);
  for (let i = 1; i <= 7; i++) {
    const day = (p.day + i) % 7;
    if (!s.workdays.includes(day)) continue;
    const local = new Date(p.year, p.month, p.date + i);
    const [h, m] = s.callbackFrom.split(':').map(Number);
    const stamp = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}:00`;
    return fromZonedTime(stamp, TZ);
  }
  return now;
}

export function isWithinAnsweringHours(now: Date, s: EngineerSettings): boolean {
  const p = londonParts(now);
  return s.answeringHours.some((w) => w.days.includes(p.day) && p.minutes >= toMinutes(w.from) && p.minutes < toMinutes(w.to));
}

function sameLondonDay(a: Date, b: Date): boolean {
  const x = londonParts(a);
  const y = londonParts(b);
  return x.year === y.year && x.month === y.month && x.date === y.date;
}

export function isDigestDue(now: Date, lastDigestAt: Date | null, s: EngineerSettings): boolean {
  const p = londonParts(now);
  if (!s.workdays.includes(p.day)) return false;
  if (p.minutes < toMinutes(s.digestTime)) return false;
  return !lastDigestAt || !sameLondonDay(lastDigestAt, now);
}
