/**
 * B4: next year's visit pencilled in automatically. Pure date rules – the numbers below are the backlog's
 * defaults and easy to change here.
 */
import { dayLabel } from './booking';
import { formatHour, londonParts } from './time';
import { REMIND_DAYS } from './reminders';

/** Book the next visit this many weeks after this one: the same weekday, a week before the anniversary. */
export const REBOOK_WEEKS = 51;

/** Bank holidays in England & Wales (gov.uk), 2026–2028. Add the next year here when it is published. */
export const BANK_HOLIDAYS: readonly string[] = [
  '2026-01-01', '2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-08-31', '2026-12-25', '2026-12-28',
  '2027-01-01', '2027-03-26', '2027-03-29', '2027-05-03', '2027-05-31', '2027-08-30', '2027-12-27', '2027-12-28',
  '2028-01-03', '2028-04-14', '2028-04-17', '2028-05-01', '2028-05-29', '2028-08-28', '2028-12-25', '2028-12-26',
];

/** Assumed: a pencilled-in visit starts between these times (the Book it exact-time range). */
const EARLIEST = 7 * 60;
const LATEST = 20 * 60;

const toDate = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const addDays = (iso: string, n: number) => new Date(toDate(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (iso: string) => toDate(iso).getUTCDay(); // 0 = Sunday

export function isWorkingDay(iso: string): boolean {
  const w = weekday(iso);
  return w !== 0 && w !== 6 && !BANK_HOLIDAYS.includes(iso);
}

/** The day itself if it is a working day, otherwise the working day before. */
export function workingDayOnOrBefore(iso: string): string {
  let d = iso;
  while (!isWorkingDay(d)) d = addDays(d, -1);
  return d;
}

/** The next visit: 51 weeks after this one, moved back off weekends and bank holidays, and never after `dueBy`. */
export function pencilDate(visitIso: string, dueBy: string | null): string {
  let d = addDays(visitIso, REBOOK_WEEKS * 7);
  if (dueBy && d > dueBy) d = dueBy;
  return workingDayOnOrBefore(d);
}

/**
 * If Gary is already booked on `target`, the nearest free working day earlier that week (back to Monday).
 * Assumed: if the whole week up to then is full, keep `target` – he'll see both and can move one.
 */
export function pickFreeDay(target: string, isFree: (iso: string) => boolean): string {
  if (isFree(target)) return target;
  for (let d = addDays(target, -1); weekday(d) !== 0; d = addDays(d, -1)) {
    if (isWorkingDay(d) && isFree(d)) return d;
  }
  return target;
}

/** The London time of day of the visit, rounded down to the quarter hour, between 7am and 8pm. */
export function pencilTime(at: Date): string {
  const mins = Math.min(LATEST, Math.max(EARLIEST, Math.floor(londonParts(at).minutes / 15) * 15));
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/** "Tue 9 Nov at 3pm" – for the customer's text. */
export function pencilledShort(date: string, time: string): string {
  return `${dayLabel(date)} at ${formatHour(time)}`;
}

/** "Tue 9 Nov 2027, 3pm" – for the record. */
export function pencilledLong(date: string, time: string): string {
  return `${dayLabel(date)} ${date.slice(0, 4)}, ${formatHour(time)}`;
}

/** The month the "confirm by text" goes out: 30 days before the gas safety record is due, or before the visit (service records). */
export function confirmMonth(date: string, dueBy: string | null): string {
  return toDate(addDays(dueBy ?? date, -REMIND_DAYS)).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
}

/** A reply asking to change the pencilled-in visit: the first word is CHANGE (any case, punctuation ignored). */
export function isChange(body: string): boolean {
  return (body.trim().split(/\s+/)[0] ?? '').replace(/[^a-z]/gi, '').toLowerCase() === 'change';
}
