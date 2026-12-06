import { londonDate } from './time';

/** Quick date chips on Jobs, Gas safety records, Invoices and Everything you've sent. Weeks start on Monday; all in London time. */
export type Chip = 'today' | 'tomorrow' | 'week' | 'nextweek' | 'lastweek' | 'month';
export interface DateRange { from: string; to: string }

export const CHIPS: { key: Chip; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'week', label: 'This week' },
  { key: 'nextweek', label: 'Next week' },
  { key: 'month', label: 'This month' },
];
export const JOB_CHIPS: { key: Chip; label: string }[] = [...CHIPS.slice(0, 4), { key: 'lastweek', label: 'Last week' }, CHIPS[4]];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);
function add(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}
const validDate = (s: unknown): s is string => typeof s === 'string' && DATE.test(s) && iso(new Date(`${s}T12:00:00Z`)) === s;

export function rangeFor(chip: Chip, now: Date): DateRange {
  const today = londonDate(now);
  const mondayOffset = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const monday = add(today, -mondayOffset);
  switch (chip) {
    case 'today': return { from: today, to: today };
    case 'tomorrow': { const t = add(today, 1); return { from: t, to: t }; }
    case 'week': return { from: monday, to: add(monday, 6) };
    case 'nextweek': return { from: add(monday, 7), to: add(monday, 13) };
    case 'lastweek': return { from: add(monday, -7), to: add(monday, -1) };
    case 'month': {
      const [y, m] = today.split('-').map(Number);
      return { from: `${today.slice(0, 7)}-01`, to: iso(new Date(Date.UTC(y, m, 0, 12))) };
    }
  }
}

export interface RangeParams { range?: string; from?: string; to?: string }
/** The range in the page's query string: a chip, or custom dates (one date = that day). null = no date filter. */
export function parseRange(p: RangeParams, now: Date): DateRange | null {
  if (p.range && [...JOB_CHIPS].some((c) => c.key === p.range)) return rangeFor(p.range as Chip, now);
  const from = validDate(p.from) ? p.from : null;
  const to = validDate(p.to) ? p.to : null;
  if (!from && !to) return null;
  const a = from ?? to!, b = to ?? from!;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

export function inRange(when: string | Date, r: DateRange): boolean {
  const day = typeof when === 'string' ? when : londonDate(when);
  return day >= r.from && day <= r.to;
}

export function matchesSearch(fields: (string | null | undefined)[], q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((f) => (f ?? '').toLowerCase().includes(needle));
}
