import { SLOT_HOURS, defaultMinutes, dayLabel, slotWord, type BookingSlot } from './booking';
import type { HeardAbout } from './heard-about';
import { formatHour, toMinutes } from './time';
import type { JobType } from './types';

/**
 * J2 "Add a job yourself": the "What?" chips. Each is one of the reader's job types, so the inbox order, big-job
 * handling, records and B4 all work as for any other enquiry. Easy to change: edit this list.
 * `minutes` is how long an exact-time visit takes (G3 lengths; a quote is a look round, not the install itself).
 */
export const JOB_KINDS = [
  { value: 'breakdown', label: 'Breakdown', jobType: 'no_heat', minutes: 60 },
  { value: 'service', label: 'Boiler service', jobType: 'service_cert', minutes: 60 },
  { value: 'landlord', label: 'Landlord gas check', jobType: 'service_cert', minutes: 60 },
  { value: 'quote', label: 'New boiler quote', jobType: 'install', minutes: 60 },
  { value: 'install', label: 'Install', jobType: 'install', minutes: defaultMinutes('install') },
  { value: 'other', label: 'Other', jobType: 'other', minutes: 60 },
] as const satisfies readonly { value: string; label: string; jobType: JobType; minutes: number }[];

export type JobKind = (typeof JOB_KINDS)[number]['value'];
export const jobKind = (v: unknown) => JOB_KINDS.find((k) => k.value === v) ?? null;

/** "about 1 hour" / "all day" – shown on each chip. */
export function kindLength(k: (typeof JOB_KINDS)[number]): string {
  if (k.value === 'install') return 'all day';
  const m: number = k.minutes;
  return m === 60 ? 'about 1 hour' : `about ${m / 60} hours`;
}

/** The slot picked for you: installs take all day (G3). */
export const kindSlot = (k: JobKind | null | undefined): BookingSlot | null => (k === 'install' ? 'allday' : null);

/**
 * "How did they get in touch?" Feeds "how did you hear" (B3) where it means the same thing.
 * A job added by hand is never counted as a missed call caught.
 */
export const CONTACT_WAYS = [
  { value: 'phone', label: 'Phone' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'in_person', label: 'In person' },
  { value: 'recommended', label: 'Recommended' },
  { value: 'other', label: 'Other' },
] as const;
export type ContactWay = (typeof CONTACT_WAYS)[number]['value'];
export const contactWay = (v: unknown): ContactWay | null => CONTACT_WAYS.find((c) => c.value === v)?.value ?? null;
export const CONTACT_LABELS = Object.fromEntries(CONTACT_WAYS.map((c) => [c.value, c.label])) as Record<ContactWay, string>;
export const heardAboutFor = (c: ContactWay | null): HeardAbout | null => (c === 'recommended' ? 'recommendation' : null);

/**
 * Assumed until Gary says otherwise: his working hours for "outside your hours" warnings. His working days come
 * from Settings (workdays). Easy to change here.
 */
export const WORK_HOURS = { from: '08:00', to: '18:00' };

/** A booked visit as London minutes-of-the-day on one date, for clash warnings. */
export interface DayTimes { date: string; from: number; to: number; name: string }

/** The minutes-of-the-day a slot or exact time covers. */
export function slotTimes(slot: BookingSlot, time?: string | null, minutes = 60): { from: number; to: number } {
  if (slot === 'exact') {
    const from = toMinutes(time ?? '00:00');
    return { from, to: from + minutes };
  }
  const h = SLOT_HOURS[slot];
  return { from: toMinutes(h.from), to: toMinutes(h.to) };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const hoursText = (days: number[]) => {
  const d = [...days].sort((a, b) => a - b);
  const run = d.length > 1 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const daysText = d.length === 0 ? 'no days' : run ? `${WEEKDAYS[d[0]]}–${WEEKDAYS[d[d.length - 1]]}` : d.map((x) => WEEKDAYS[x]).join(', ');
  return `${daysText} ${formatHour(WORK_HOURS.from)}–${formatHour(WORK_HOURS.to)}`;
};

/**
 * Warnings for a time Gary is about to book – never a block: a clash with another booked job, and a day or time
 * outside his working hours.
 */
export function whenWarnings(pick: { date: string; slot: BookingSlot; time?: string | null; minutes?: number }, workdays: number[], booked: DayTimes[]): string[] {
  const t = slotTimes(pick.slot, pick.time, pick.minutes);
  const out: string[] = [];
  for (const b of booked) {
    if (b.date === pick.date && b.from < t.to && t.from < b.to) out.push(`Clashes with ${b.name} (${dayLabel(b.date)})`);
  }
  if (!workdays.includes(weekday(pick.date)) || t.from < toMinutes(WORK_HOURS.from) || t.to > toMinutes(WORK_HOURS.to)) {
    out.push(`Outside your hours (${hoursText(workdays)})`);
  }
  return out;
}

/** "Thu 3 Dec, 9am" – for the Save button. */
export const pickText = (date: string, slot: BookingSlot, time?: string | null) => `${dayLabel(date)}, ${slotWord(slot, time)}`;
