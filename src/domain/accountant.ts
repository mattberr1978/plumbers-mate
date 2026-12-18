/**
 * X1: what goes to the accountant – the periods Gary can pick, the CSV of invoices and the totals. Pure, so it's easy to test.
 * Dates are London dates (YYYY-MM-DD).
 */
import { londonDate } from './time';

export interface Period { key: string; from: string; to: string; label: string }

/** One invoice as the accountant sees it. */
export interface ExportRow {
  number: string;
  /** Issue date, as printed on the invoice. */
  date: string;
  customer: string;
  jobAddress: string;
  totalPence: number;
  paidDate: string | null;
  status: 'Paid' | 'Unpaid' | 'Overdue';
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function month(y: number, m: number): Period {
  return { key: `${y}-${pad(m)}`, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(daysIn(y, m))}`, label: `${MONTHS[m - 1]} ${y}` };
}

function taxYear(start: number): Period {
  return { key: `tax-${start}`, from: `${start}-04-06`, to: `${start + 1}-04-05`, label: `Tax year ${start}–${String(start + 1).slice(2)}` };
}

/** The UK tax year (6 April to 5 April) a date falls in. */
export function taxYearOf(date: string): Period {
  const y = Number(date.slice(0, 4));
  return taxYear(date.slice(5) >= '04-06' ? y : y - 1);
}

/** Back `n` months from a London date's month: [year, month 1–12]. */
function monthsBack(today: string, n: number): [number, number] {
  const total = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1 - n;
  return [Math.floor(total / 12), (total % 12) + 1];
}

/** What Gary can pick: this and last tax year, then the last 12 months, newest first. */
export function exportPeriods(now: Date): Period[] {
  const today = londonDate(now);
  const thisYear = taxYearOf(today);
  const start = Number(thisYear.key.slice(4));
  return [thisYear, taxYear(start - 1), ...Array.from({ length: 12 }, (_, i) => month(...monthsBack(today, i)))];
}

/** Assumed default: last month – the one most often asked for. */
export function defaultPeriod(now: Date): Period {
  return month(...monthsBack(londonDate(now), 1));
}

/** A period from its key ("2026-11" or "tax-2026"); null if it isn't one. */
export function parsePeriod(key: string | undefined | null): Period | null {
  if (!key) return null;
  let m = /^tax-(\d{4})$/.exec(key);
  if (m) return taxYear(Number(m[1]));
  m = /^(\d{4})-(\d{2})$/.exec(key);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return month(Number(m[1]), Number(m[2]));
  return null;
}

/** The calendar months a period covers, first to last (a tax year: 6–30 April, May … March, 1–5 April). */
export function periodMonths(p: Pick<Period, 'from' | 'to'>): Period[] {
  const out: Period[] = [];
  let y = Number(p.from.slice(0, 4)); let m = Number(p.from.slice(5, 7));
  const last = p.to.slice(0, 7);
  while (out.length < 13) {
    const mo = month(y, m);
    const from = mo.from < p.from ? p.from : mo.from;
    const to = mo.to > p.to ? p.to : mo.to;
    // A month the period only partly covers says which days, e.g. "6–30 April 2026".
    out.push(from === mo.from && to === mo.to ? mo : { ...mo, from, to, label: `${Number(from.slice(8))}–${Number(to.slice(8))} ${mo.label}` });
    if (mo.key === last) break;
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

export const inPeriod = (date: string, p: Pick<Period, 'from' | 'to'>) => date >= p.from && date <= p.to;

const HEADER = ['Invoice number', 'Date', 'Customer', 'Job address', 'Total (£)', 'Paid date', 'Status'];

/** A CSV cell: quoted when needed, and never the start of a spreadsheet formula. */
function cell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const pounds = (pence: number) => (pence / 100).toFixed(2);

/** The spreadsheet: header + one line per invoice; opens straight into Excel, Numbers or Google Sheets. */
export function toCsv(rows: ExportRow[]): string {
  const lines = [HEADER, ...rows.map((r) => [r.number, r.date, r.customer, r.jobAddress, pounds(r.totalPence), r.paidDate ?? '', r.status])];
  return lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}

export interface Totals { count: number; invoicedPence: number; paidPence: number; unpaidPence: number }

export function summarise(rows: ExportRow[]): Totals {
  const paid = rows.filter((r) => r.status === 'Paid').reduce((s, r) => s + r.totalPence, 0);
  const invoiced = rows.reduce((s, r) => s + r.totalPence, 0);
  return { count: rows.length, invoicedPence: invoiced, paidPence: paid, unpaidPence: invoiced - paid };
}

/** Totals for each of the last `n` months (by invoice date), newest first; months with nothing are included. */
export function monthlyTotals(rows: ExportRow[], now: Date, n = 6): (Totals & { key: string; label: string })[] {
  const today = londonDate(now);
  return Array.from({ length: n }, (_, i) => {
    const p = month(...monthsBack(today, i));
    return { key: p.key, label: p.label, ...summarise(rows.filter((r) => inPeriod(r.date, p))) };
  });
}

/** File names for the downloads, e.g. "Gary Gas invoices November 2026.csv". */
export function exportFileName(tradingName: string, p: Period, ext: 'csv' | 'pdf'): string {
  const name = tradingName.replace(/[^A-Za-z0-9 &'-]/g, '').trim() || 'Invoices';
  return `${name} invoices ${p.label.replace('–', '-')}.${ext}`;
}

/** The email (or share message) that goes with the two files. */
export function accountantMessage(i: { tradingName: string; firstName: string; period: Period; totals: Totals; money: (pence: number) => string }): { title: string; text: string } {
  const title = `${i.tradingName} invoices – ${i.period.label}`;
  const t = i.totals;
  const lines = t.count === 0
    ? [`No invoices for ${i.period.label}.`]
    : [`Here are my invoices for ${i.period.label}: a spreadsheet of all ${t.count} and a one-page summary.`, '', `Invoiced: ${i.money(t.invoicedPence)}`, `Paid: ${i.money(t.paidPence)}`, `Unpaid: ${i.money(t.unpaidPence)}`];
  return { title, text: ['Hi,', '', ...lines, '', `Thanks, ${i.firstName || i.tradingName}`].join('\n') };
}
