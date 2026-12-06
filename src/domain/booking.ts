import { fromZonedTime } from 'date-fns-tz';
import { formatHour, TZ, londonParts } from './time';
import type { JobType } from './types';

export const BOOKING_SLOTS = ['morning', 'afternoon', 'evening', 'allday', 'exact'] as const;
export type BookingSlot = (typeof BOOKING_SLOTS)[number];

/** Assumed until Gary says otherwise: the hours each named slot covers. */
export const SLOT_HOURS: Record<Exclude<BookingSlot, 'exact'>, { from: string; to: string; label: string }> = {
  morning: { from: '08:00', to: '12:00', label: 'Morning 8–12' },
  afternoon: { from: '12:00', to: '17:00', label: 'Afternoon 12–5' },
  evening: { from: '17:00', to: '20:00', label: 'Evening 5–8' },
  allday: { from: '08:00', to: '17:00', label: 'All day 8–5' },
};

/** Assumed default length of a visit, in minutes. */
const DEFAULT_MINUTES: Record<JobType, number> = { service_cert: 60, no_heat: 60, plumbing: 60, install: 300, other: 60 };
export function defaultMinutes(j: JobType | null | undefined): number {
  return j ? DEFAULT_MINUTES[j] : 60;
}

/** The slot pre-selected on Book it: installs take all day. */
export function defaultSlot(j: JobType | null | undefined): BookingSlot | null {
  return j === 'install' ? 'allday' : null;
}

/** Shown beside installs so Gary knows what the 5 hours means. */
export function installLengthNote(j: JobType | null | undefined): string | null {
  return j === 'install' ? 'about 4–6 hours' : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** How far ahead a job can be booked (boiler installs are often weeks or months out). */
export const BOOK_AHEAD_DAYS = 183;

/** The next `count` days from today (London), e.g. "Wed 2 Dec". 14 quick-pick tiles by default. */
export function bookingDays(now: Date, count = 14): { value: string; label: string }[] {
  const p = londonParts(now);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(p.year, p.month, p.date + i));
    return { value: d.toISOString().slice(0, 10), label: dayLabel(d.toISOString().slice(0, 10)) };
  });
}

function parseDate(date: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error('Pick a day');
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.toISOString().slice(0, 10) !== date) throw new Error('Pick a day');
  return d;
}

export function dayLabel(date: string): string {
  return parseDate(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Exact start times Gary can choose, every 15 minutes from 7am to 8pm. */
export function exactTimeOptions(): string[] {
  const out: string[] = [];
  for (let m = 7 * 60; m <= 20 * 60; m += 15) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  return out;
}

function london(date: string, hhmm: string): Date {
  return fromZonedTime(`${date}T${hhmm}:00`, TZ);
}

/** Real start and end instants for a booking (the day and hours are London wall-clock time). `minutes` overrides the job type's length. */
export function bookingWindow(date: string, slot: BookingSlot, jobType: JobType | null | undefined, time?: string | null, minutes?: number | null): { start: Date; end: Date } {
  parseDate(date);
  if (slot === 'exact') {
    if (!time || !/^\d{2}:\d{2}$/.test(time) || !exactTimeOptions().includes(time)) {
      throw new Error(time && /^\d{2}:\d{2}$/.test(time) ? 'Times go in 15-minute steps, 7am to 8pm' : 'Pick a time');
    }
    const start = london(date, time);
    return { start, end: new Date(start.getTime() + (minutes ?? defaultMinutes(jobType)) * 60000) };
  }
  const hours = SLOT_HOURS[slot];
  if (!hours) throw new Error('Pick a time of day');
  return { start: london(date, hours.from), end: london(date, hours.to) };
}

/** "morning", "afternoon", "evening" or "2:15pm". */
export function slotWord(slot: BookingSlot, time?: string | null): string {
  if (slot === 'allday') return 'all day';
  return slot === 'exact' ? formatHour(time ?? '00:00') : slot;
}

/** "Thu 3 Dec, morning" */
export function bookingWhen(date: string, slot: BookingSlot, time?: string | null): string {
  return `${dayLabel(date)}, ${slotWord(slot, time)}`;
}

/** Today (London) as YYYY-MM-DD, and the last bookable day. */
export function bookingRange(now: Date): { first: string; last: string } {
  const d = bookingDays(now, BOOK_AHEAD_DAYS);
  return { first: d[0].value, last: d[d.length - 1].value };
}

/** A real date from today up to about six months ahead. */
export function isBookableDate(now: Date, date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  try { parseDate(date); } catch { return false; }
  const { first, last } = bookingRange(now);
  return date >= first && date <= last;
}
