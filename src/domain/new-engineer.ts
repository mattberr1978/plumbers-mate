/**
 * Checking the details Matt types in when he adds a real engineer to the live copy
 * (`npm run add-engineer`). Pure rules so the script and the server agree.
 */
import { DEFAULT_SETTINGS, type AnsweringWindow } from './types';
import { isUkMobile, normalisePhone } from './phone';
import { isFullPostcode } from './postcode';

export interface NewEngineerInput {
  businessName?: string;
  ownerFirstName?: string;
  mobile?: string;
  businessNumber?: string;
  basePostcode?: string;
  gasSafeNumber?: string;
  /** e.g. "Mon-Fri 15:00-19:00, Sat 09:00-12:00". Blank = the usual hours. */
  hours?: string;
}

export interface NewEngineer {
  businessName: string;
  ownerFirstName: string;
  mobileNumber: string;
  businessNumber: string;
  basePostcode: string;
  gasSafeNumber: string;
  answeringHours: AnsweringWindow[];
}

export type NewEngineerField = keyof NewEngineerInput;
export type NewEngineerResult = { ok: true; value: NewEngineer } | { ok: false; errors: Partial<Record<NewEngineerField, string>> };

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const dayIndex = (s: string) => DAYS.indexOf(s.trim().toLowerCase().slice(0, 3));

function parseTime(s: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function parseDays(s: string): number[] | null {
  const days: number[] = [];
  for (const part of s.split(',')) {
    const [a, b] = part.split('-');
    const from = dayIndex(a ?? '');
    if (from < 0) return null;
    if (b === undefined) { days.push(from); continue; }
    const to = dayIndex(b);
    if (to < 0) return null;
    for (let d = from; ; d = (d + 1) % 7) { days.push(d); if (d === to) break; }
  }
  return days;
}

/** "Mon-Fri 15:00-19:00, Sat 09:00-12:00" → answering windows. Null if it can't be understood. */
export function parseHours(raw: string): AnsweringWindow[] | null {
  const windows: AnsweringWindow[] = [];
  // Windows are separated by commas that follow a time ("…19:00, Sat …"); commas between days stay.
  for (const chunk of raw.split(/(?<=\d)\s*,/)) {
    const m = /^\s*([a-z,\s-]+?)\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$/i.exec(chunk);
    if (!m) return null;
    const days = parseDays(m[1].replace(/\s+/g, ''));
    const from = parseTime(m[2]);
    const to = parseTime(m[3]);
    if (!days || !from || !to || from >= to) return null;
    windows.push({ days, from, to });
  }
  return windows.length ? windows : null;
}

function tidyPostcode(raw: string): string {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  return s.length > 3 ? `${s.slice(0, -3)} ${s.slice(-3)}` : s;
}

export function parseNewEngineer(input: NewEngineerInput): NewEngineerResult {
  const errors: Partial<Record<NewEngineerField, string>> = {};
  const text = (v: string | undefined) => (v ?? '').trim();

  const businessName = text(input.businessName);
  if (!businessName) errors.businessName = 'Type the business name.';
  const ownerFirstName = text(input.ownerFirstName);
  if (!ownerFirstName) errors.ownerFirstName = 'Type the engineer’s first name.';

  const mobileNumber = normalisePhone(text(input.mobile));
  if (!isUkMobile(mobileNumber)) errors.mobile = 'Type the engineer’s own UK mobile (07…) – log-in codes are texted to it.';
  const businessNumber = normalisePhone(text(input.businessNumber));
  if (!businessNumber) errors.businessNumber = 'Type the business phone number customers ring (a UK number).';

  const basePostcode = tidyPostcode(text(input.basePostcode));
  if (!isFullPostcode(basePostcode)) errors.basePostcode = 'Type the full base postcode, e.g. SE12 8AA.';
  const gasSafeNumber = text(input.gasSafeNumber).replace(/\s+/g, '');
  if (!/^\d{6,7}$/.test(gasSafeNumber)) errors.gasSafeNumber = 'Type the Gas Safe number (6 or 7 digits).';

  const hoursText = text(input.hours);
  const answeringHours = hoursText ? parseHours(hoursText) : DEFAULT_SETTINGS.answeringHours;
  if (!answeringHours) errors.hours = 'Type hours like “Mon-Fri 15:00-19:00, Sat 09:00-12:00”.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { businessName, ownerFirstName, mobileNumber: mobileNumber!, businessNumber: businessNumber!, basePostcode, gasSafeNumber, answeringHours: answeringHours! },
  };
}

/** Web address part for the engineer's site, e.g. "Dave's Heating" → "daves-heating". */
export function slugFor(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'engineer';
}
