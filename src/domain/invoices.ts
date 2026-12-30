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

/** I4: the newest price Gary charged for an item – for this customer, and for anyone. A hint only. */
export interface LastPrice { customerPence?: number; anyonePence?: number }

export const itemKey = (description: string) => description.trim().toLowerCase().replace(/\s+/g, ' ');

/** Newest first; cancelled invoices and blank (£0) prices are skipped. Keyed by itemKey(description). */
export function lastPrices(invoices: { createdAt: Date; status: string; content: unknown }[], customerId: string | null | undefined): Map<string, LastPrice> {
  const out = new Map<string, LastPrice>();
  const newest = invoices.filter((d) => d.status !== 'void').sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  for (const d of newest) {
    const c = (d.content ?? {}) as Partial<InvoiceContent>;
    if (!Array.isArray(c.lines)) continue;
    const mine = !!customerId && c.customerId === customerId;
    for (const l of c.lines) {
      if (!l?.description || !(l.unitPence > 0)) continue;
      const k = itemKey(l.description);
      const seen = out.get(k) ?? {};
      if (seen.anyonePence === undefined) seen.anyonePence = l.unitPence;
      if (mine && seen.customerPence === undefined) seen.customerPence = l.unitPence;
      out.set(k, seen);
    }
  }
  return out;
}

/** "Last time for Lena: £85.00", or "Last time: £95.00" when only someone else has been charged for it. */
export function lastPriceHint(p: LastPrice | undefined, customerName: string): string | null {
  if (p?.customerPence) return `Last time for ${customerName.trim().split(/\s+/)[0]}: ${formatMoney(p.customerPence)}`;
  if (p?.anyonePence) return `Last time: ${formatMoney(p.anyonePence)}`;
  return null;
}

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
  /** Who pays: the customer's name and billing address (I3). Older invoices don't have these. */
  billToName?: string;
  billToAddress?: string;
  /** Where the work was done, only when it differs from who pays (I3). Null/missing = same as the customer's. */
  jobAddress?: string | null;
  sections?: { heading: string; rows: [string, string][] }[];
  showBank?: boolean;
  /** London dates (YYYY-MM-DD) of the last reminder text, and of the one automatic reminder. */
  remindedAt?: string;
  autoRemindedAt?: string;
}

/** Assumed: the automatic reminder goes out this many days after the due date. */
export const AUTO_REMINDER_DAYS = 7;

/** Assumed: invoice numbers start with INV unless Gary sets his own prefix (one prefix, set in invoice settings). */
export const DEFAULT_INVOICE_PREFIX = 'INV';

/** "gg " → "GG". Letters and numbers only, up to 10. Blank → the default. Anything else → null. */
export function cleanInvoicePrefix(s: string): string | null {
  const t = s.trim().toUpperCase();
  if (!t) return DEFAULT_INVOICE_PREFIX;
  return /^[A-Z0-9]{1,10}$/.test(t) ? t : null;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The job address to print, or null when it's blank or just the customer's own address written differently. */
export function jobAddressToShow(billTo: string | null | undefined, job: string | null | undefined): string | null {
  const j = job?.trim();
  if (!j) return null;
  return squash(j) === squash(billTo ?? '') ? null : j;
}
