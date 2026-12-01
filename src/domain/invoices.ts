import { toZonedTime } from 'date-fns-tz';
import { TZ } from './time';

export interface InvoiceLine { description: string; quantity: number; unitPence: number }
export interface QuickItem { description: string; pricePence: number }

/** Assumed: these are Gary's common items. He sets the prices once (0 = ask each time). */
export const DEFAULT_QUICK_ITEMS: QuickItem[] = [
  { description: 'Landlord gas safety record', pricePence: 6000 },
  { description: 'Boiler service', pricePence: 7500 },
  { description: 'Call-out + first hour', pricePence: 8500 },
  { description: 'Labour per hour', pricePence: 5500 },
  { description: 'Parts', pricePence: 0 },
];

/** Assumed: VAT, when switched on, is a flat 20%. */
export const VAT_RATE = 0.2;

/** "85", "£85.50", "1,250.5" → pence. Anything else (blank, words, negatives) → null. */
export function parseMoney(s: string): number | null {
  const t = s.replace(/[£,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

export const formatMoney = (pence: number) => `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const lineTotal = (l: InvoiceLine) => Math.round(l.quantity * l.unitPence);

export function invoiceTotals(lines: InvoiceLine[], vat: boolean) {
  const netPence = lines.reduce((s, l) => s + lineTotal(l), 0);
  const vatPence = vat ? Math.round(netPence * VAT_RATE) : 0;
  return { netPence, vatPence, totalPence: netPence + vatPence };
}

const londonDate = (d: Date) => {
  const z = toZonedTime(d, TZ);
  return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`;
};

/** The London date `days` after `now`, as YYYY-MM-DD. */
export function dueDate(now: Date, days: number): string {
  const [y, m, d] = londonDate(now).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Overdue from the day after the due date (London). */
export const isOverdue = (due: string, now: Date) => londonDate(now) > due;

export const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** What is stored in a document's content for an invoice. */
export interface InvoiceContent {
  lines: InvoiceLine[];
  netPence: number; vatPence: number; totalPence: number;
  vat: boolean;
  dueDate: string;
  paidAt?: string;
  customerId?: string | null;
  propertyId?: string | null;
  sections?: { heading: string; rows: [string, string][] }[];
  showBank?: boolean;
  /** London dates (YYYY-MM-DD) of the last reminder text, and of the one automatic reminder. */
  remindedAt?: string;
  autoRemindedAt?: string;
}

/** Assumed: the automatic reminder goes out this many days after the due date. */
export const AUTO_REMINDER_DAYS = 7;
