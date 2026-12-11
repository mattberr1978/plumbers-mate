/**
 * SR1: service days (rounds). Gary says which areas (postcode districts, e.g. SE12) he services on which
 * weekdays; next year's visit lands on the round day for that area, up to `perDay` a day, back to back.
 * Pure rules – the numbers below are the backlog's defaults (Assumed) and easy to change here.
 */
import type { RoundsSettings } from './types';
import { addDays, BANK_HOLIDAYS, REBOOK_WEEKS } from './rebook';

export type RecordKind = 'gas_safety_record' | 'service_record';
export interface Taken { date: string; time: string; minutes: number }

/** Gas safety records: up to 2 months before the due date (the expiry date is kept), never after it. */
export const GSR_EARLY_MONTHS = 2;
/** Boiler service records (Assumed): up to 4 weeks either side of the usual 51 weeks. */
export const SERVICE_SPREAD_WEEKS = 4;
/** Each round visit (the service length in src/domain/new-job.ts). */
export const VISIT_MINUTES = 60;
/** The last start time a visit can have (the Book it exact-time range ends at 8pm). */
const LAST_START = 20 * 60;

const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const toMins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** The same day `n` months on (or back), kept inside the month: 30 Apr − 2 months → 29 Feb in a leap year. */
function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** The window the next visit must fall in. */
export function visitWindow(kind: RecordKind, checkDate: string, dueBy: string | null): { earliest: string; latest: string } {
  if (kind === 'gas_safety_record') {
    const latest = dueBy ?? addMonths(checkDate, 12);
    return { earliest: addMonths(latest, -GSR_EARLY_MONTHS), latest };
  }
  const usual = addDays(checkDate, REBOOK_WEEKS * 7);
  const latest = addDays(usual, SERVICE_SPREAD_WEEKS * 7);
  return { earliest: addDays(usual, -SERVICE_SPREAD_WEEKS * 7), latest: dueBy && dueBy < latest ? dueBy : latest };
}

/** A day Gary can do a round: one of his workdays (Mon–Sat), not a bank holiday, not while he's away. */
function canWork(iso: string, workdays: number[], away: string | null): boolean {
  const w = weekday(iso);
  if (w === 0 || !workdays.includes(w) || BANK_HOLIDAYS.includes(iso)) return false;
  return !(away && iso < away);
}

/** Round days for this outcode inside the window, latest first, skipping away days and non-working days. */
export function roundDays(r: RoundsSettings, outcode: string, win: { earliest: string; latest: string }, workdays: number[], away: string | null): string[] {
  const days = new Set(r.areas.filter((a) => a.outcode === outcode.toUpperCase()).flatMap((a) => a.days));
  if (!days.size) return [];
  const out: string[] = [];
  for (let d = win.latest; d >= win.earliest; d = addDays(d, -1)) {
    if (days.has(weekday(d)) && canWork(d, workdays, away)) out.push(d);
  }
  return out;
}

/** The first free start time on that day ('09:00', '10:00' …) or null when it already has perDay visits. */
export function nextFreeTime(r: RoundsSettings, date: string, taken: Taken[], minutes = VISIT_MINUTES): string | null {
  const that = taken.filter((t) => t.date === date);
  if (that.length >= r.perDay) return null;
  const first = toMins(r.start);
  for (let i = 0; i < r.perDay; i++) {
    const s = first + i * minutes;
    if (s > LAST_START) return null;
    const e = s + minutes;
    if (!that.some((t) => toMins(t.time) < e && toMins(t.time) + t.minutes > s)) return toTime(s);
  }
  return null;
}

/** The day and time to pencil, or null to use B4's old rule. */
export function planVisit(
  r: RoundsSettings,
  input: { kind: RecordKind; checkDate: string; dueBy: string | null; outcode: string | null; workdays: number[]; away: string | null; taken: Taken[]; sameLandlord?: { date: string }[]; from?: string },
): { date: string; time: string } | null {
  const win = visitWindow(input.kind, input.checkDate, input.dueBy);
  if (input.from && win.earliest < input.from) win.earliest = input.from;
  if (win.earliest > win.latest) return null;
  const landlordDays = [...new Set((input.sameLandlord ?? []).map((x) => x.date))]
    .filter((d) => d >= win.earliest && d <= win.latest && canWork(d, input.workdays, input.away))
    .sort().reverse();
  const roundOnes = input.outcode ? roundDays(r, input.outcode, win, input.workdays, input.away) : [];
  for (const date of [...landlordDays, ...roundOnes]) {
    const time = nextFreeTime(r, date, input.taken);
    if (time) return { date, time };
  }
  return null;
}

const FULL_POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*\d[A-Z]{2}\b/g;

/** The last full UK postcode in the text → its outward part ('4 Elm Road, Lee, SE12 9XX' → 'SE12'). */
export function outcodeOf(postcodeOrAddress: string): string | null {
  const all = [...(postcodeOrAddress ?? '').toUpperCase().matchAll(FULL_POSTCODE)];
  return all.length ? all[all.length - 1][1] : null;
}

const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/;

/** Problems with the service-days settings, in plain words; empty when they can be saved. */
export function roundsProblems(r: RoundsSettings, workdays: number[]): string[] {
  const out: string[] = [];
  for (const a of r.areas) {
    if (!OUTCODE.test(a.outcode)) out.push(`“${a.outcode}” isn’t the first part of a postcode (like SE12)`);
    if (a.days.some((d) => !Number.isInteger(d) || d < 1 || d > 6 || (d === 6 && !workdays.includes(6)))) out.push(`Pick weekdays for ${a.outcode}`);
  }
  if (new Set(r.areas.map((a) => a.outcode)).size !== r.areas.length) out.push('Each area once, please');
  if (!Number.isInteger(r.perDay) || r.perDay < 1 || r.perDay > 12) out.push('Services a day: 1 to 12');
  if (!/^(0[7-9]|1[0-2]):00$/.test(r.start)) out.push('Start between 7am and 12pm, on the hour');
  return out;
}
