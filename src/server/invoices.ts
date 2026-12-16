import { and, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import type { Providers } from '@/providers';
import { withTenant } from '@/db/client';
import { customers, documents, engineers, properties, type Document, type Engineer, type Property } from '@/db/schema';
import { billingAddress, propertyAddress } from './customers';
import { DEFAULT_BUSINESS } from '@/domain/business';
import { AUTO_REMINDER_DAYS, DEFAULT_INVOICE_PREFIX, DEFAULT_QUICK_ITEMS, cleanInvoicePrefix, jobAddressToShow, dueDate, formatMoney, invoiceTotals, isOverdue, lastPrices, longDate, type InvoiceContent, type LastPrice, type InvoiceLine, type QuickItem } from '@/domain/invoices';
import type { Clock } from '@/domain/time';
import { createDocument, getDocument, shareUrl, voidDocument } from './documents';
import { isOptedOut, recordOutbound } from './enquiries';
import { randomBytes } from 'node:crypto';
import { render } from './templates';
import { getBusinessDetails } from './business';
import { isFeatureOn } from './features';
import { mergeSettings } from './settings';

export class InvoiceError extends Error {}

function mustBeOn(eng: Engineer) {
  if (!isFeatureOn(eng, 'invoices')) throw new InvoiceError('Invoices are switched off');
}

export const invoiceContent = (d: Document) => d.content as unknown as InvoiceContent;

/** The quick-add buttons: Gary's own list if he has set one, else the assumed starting list
 *  (with travelPrices on, the starting list has no prices – he types them each time). */
export async function quickItems(eng: Pick<Engineer, 'settings'>): Promise<QuickItem[]> {
  const own = eng.settings.invoice?.quickItems;
  if (own) return own;
  return isFeatureOn(eng, 'travelPrices') ? DEFAULT_QUICK_ITEMS.map((q) => ({ ...q, pricePence: 0 })) : DEFAULT_QUICK_ITEMS;
}

/** I4: what Gary charged last time for each item (this customer first), from his own invoices. */
export async function lastPricesFor(db: Db, eng: Pick<Engineer, 'id'>, customerId: string): Promise<Map<string, LastPrice>> {
  const all = await withTenant(db, eng.id, (tx) => tx.select({ createdAt: documents.createdAt, status: documents.status, content: documents.content }).from(documents).where(eq(documents.type, 'invoice')));
  return lastPrices(all, customerId);
}

/** The next invoice number to use is at least startNumber (to carry on from GasApp), else one more than the highest so far. */
export async function saveInvoiceSettings(db: Db, engId: string, input: { startNumber?: number; prefix?: string; quickItems?: QuickItem[]; autoReminder?: boolean; reminderText?: string }) {
  const { findEngineerById } = await import('./enquiries');
  const eng = await findEngineerById(db, engId);
  if (!eng) throw new InvoiceError('Engineer not found');
  const next = { ...eng.settings.invoice };
  if (input.startNumber !== undefined) {
    if (!Number.isInteger(input.startNumber) || input.startNumber < 1 || input.startNumber > 999999) throw new InvoiceError('The first invoice number must be a whole number, 1 or more');
    next.startNumber = input.startNumber;
  }
  if (input.prefix !== undefined) {
    const prefix = cleanInvoicePrefix(input.prefix);
    if (!prefix) throw new InvoiceError('The invoice number prefix can only be letters and numbers, up to 10');
    next.prefix = prefix;
  }
  if (input.quickItems) next.quickItems = input.quickItems.filter((q) => q.description.trim()).map((q) => ({ description: q.description.trim().slice(0, 80), pricePence: Math.max(0, Math.round(q.pricePence)) }));
  if (input.autoReminder !== undefined) next.autoReminder = input.autoReminder;
  const patch: Parameters<typeof mergeSettings>[2] = { invoice: next };
  if (input.reminderText !== undefined) {
    const t = input.reminderText.trim().slice(0, 400);
    const { DEFAULT_TEMPLATES } = await import('./templates');
    const rest = { ...eng.settings.templates };
    if (t && t !== DEFAULT_TEMPLATES.invoiceReminder) rest.invoiceReminder = t; else delete rest.invoiceReminder;
    patch.templates = rest;
  }
  await mergeSettings(db, engId, patch);
}

function cleanLines(lines: InvoiceLine[]): InvoiceLine[] {
  const out = lines
    .map((l) => ({ description: l.description.trim().slice(0, 120), quantity: Number(l.quantity), unitPence: Math.round(l.unitPence) }))
    .filter((l) => l.description || l.quantity || l.unitPence);
  if (out.length === 0) throw new InvoiceError('Add at least one line');
  for (const l of out) {
    if (!l.description) throw new InvoiceError('Every line needs a description');
    if (!(l.quantity > 0) || l.quantity > 10000) throw new InvoiceError(`How many “${l.description}”? It needs a quantity above 0`);
    if (!(l.unitPence >= 0) || l.unitPence > 100_000_000) throw new InvoiceError(`“${l.description}” needs a price`);
  }
  return out;
}

const qty = (n: number) => String(Math.round(n * 100) / 100);

/** Who the invoice is for and where the job was: kept as-is when the lines change, it's paid or re-issued. */
type Who = Pick<InvoiceContent, 'customerId' | 'propertyId' | 'billToName' | 'billToAddress' | 'jobAddress'>;
const whoOf = (c: InvoiceContent): Who => ({ customerId: c.customerId, propertyId: c.propertyId, billToName: c.billToName, billToAddress: c.billToAddress, jobAddress: c.jobAddress });

/** What is stored, and what the PDF prints (sections), for a set of lines. */
function buildContent(lines: InvoiceLine[], vat: boolean, due: string, link: Who, paidAt?: string): InvoiceContent {
  const t = invoiceTotals(lines, vat);
  const totals: [string, string][] = vat
    ? [['Subtotal', formatMoney(t.netPence)], ['VAT (20%)', formatMoney(t.vatPence)], ['Total', formatMoney(t.totalPence)]]
    : [['Total', formatMoney(t.totalPence)]];
  return {
    lines, vat, ...t, dueDate: due, paidAt, ...link,
    showBank: !paidAt,
    sections: [
      { heading: 'Invoice', rows: [['Pay by', longDate(due)], ...(paidAt ? [['PAID', `Thank you – paid on ${longDate(paidAt)}`] as [string, string]] : [])] },
      { heading: 'What this is for', rows: lines.map((l) => [l.description + (l.quantity === 1 ? '' : ` (${qty(l.quantity)} × ${formatMoney(l.unitPence)})`), formatMoney(Math.round(l.quantity * l.unitPence))] as [string, string]) },
      { heading: paidAt ? 'Total paid' : 'Total to pay', rows: totals },
    ],
  };
}

/**
 * propertyId or jobAddress = the job was somewhere other than the customer's own address (e.g. a contractor pays for
 * work at a tenant's flat). Neither = the job was at the customer's address.
 */
export interface NewInvoice { customerId: string; propertyId?: string | null; jobAddress?: string | null; lines: InvoiceLine[] }

export async function createInvoice(db: Db, eng: Engineer, input: NewInvoice, clock: Clock): Promise<Document> {
  mustBeOn(eng);
  const lines = cleanLines(input.lines);
  const [c] = await withTenant(db, eng.id, (tx) => tx.select().from(customers).where(eq(customers.id, input.customerId))).catch(() => []);
  if (!c) throw new InvoiceError('Pick a customer');
  let property: Property | undefined;
  if (input.propertyId) {
    [property] = await withTenant(db, eng.id, (tx) => tx.select().from(properties).where(and(eq(properties.id, input.propertyId!), eq(properties.customerId, c.id))));
    if (!property) throw new InvoiceError('That property isn’t this customer’s');
  }
  const biz = (await getBusinessDetails(db, eng.id)) ?? DEFAULT_BUSINESS;
  const billToAddress = billingAddress(c);
  const typed = input.jobAddress?.trim().slice(0, 300);
  const jobAddress = jobAddressToShow(billToAddress, property ? propertyAddress(property) : typed);
  return createDocument(db, eng, {
    type: 'invoice',
    customerName: c.name, customerPhone: c.phone, customerEmail: c.email,
    propertyAddress: jobAddress ?? (billToAddress || null),
    minNumber: eng.settings.invoice?.startNumber,
    prefix: eng.settings.invoice?.prefix ?? DEFAULT_INVOICE_PREFIX,
    content: buildContent(lines, biz.vatRegistered, dueDate(clock.now(), biz.paymentTermsDays), { customerId: c.id, propertyId: property?.id ?? null, billToName: c.name, billToAddress, jobAddress }) as unknown as Record<string, unknown>,
  }, clock);
}

async function mustGetInvoice(db: Db, eng: Engineer, id: string): Promise<Document> {
  const d = await getDocument(db, eng.id, id);
  if (!d || d.type !== 'invoice') throw new InvoiceError('Invoice not found');
  return d;
}

const save = (db: Db, eng: Engineer, id: string, content: InvoiceContent, extra: Partial<typeof documents.$inferInsert> = {}) =>
  withTenant(db, eng.id, (tx) => tx.update(documents).set({ content: content as unknown as Record<string, unknown>, ...extra }).where(eq(documents.id, id)));

/** Only a draft can be changed. Once it's sent, void it and re-issue. */
export async function updateInvoiceDraft(db: Db, eng: Engineer, id: string, rawLines: InvoiceLine[]): Promise<void> {
  mustBeOn(eng);
  const d = await mustGetInvoice(db, eng, id);
  if (d.status !== 'draft') throw new InvoiceError('This invoice has been sent, so it can’t be changed. Cancel it and make a new one.');
  const c = invoiceContent(d);
  await save(db, eng, id, buildContent(cleanLines(rawLines), c.vat, c.dueDate, whoOf(c)));
}

/** First send of a draft: "Pay by" is send date + payment terms, and the content is rebuilt to match. */
export async function setDueOnSend(db: Db, eng: Engineer, d: Document, clock: Clock): Promise<void> {
  if (d.type !== 'invoice' || d.status !== 'draft' || !Array.isArray(invoiceContent(d).lines)) return;
  const biz = (await getBusinessDetails(db, eng.id)) ?? DEFAULT_BUSINESS;
  const c = invoiceContent(d);
  await save(db, eng, d.id, buildContent(c.lines, c.vat, dueDate(clock.now(), biz.paymentTermsDays), whoOf(c)));
}

/** Mark paid, with today's date. Works on a draft (paid on the spot) or a sent invoice. */
export async function markPaid(db: Db, eng: Engineer, id: string, clock: Clock): Promise<void> {
  mustBeOn(eng);
  const d = await mustGetInvoice(db, eng, id);
  if (d.status !== 'draft' && d.status !== 'sent') throw new InvoiceError('This invoice can’t be marked paid');
  const c = invoiceContent(d);
  const paidAt = dueDate(clock.now(), 0);
  await save(db, eng, id, buildContent(c.lines, c.vat, c.dueDate, whoOf(c), paidAt), { status: 'paid' });
}

/** Undo for Mark paid: back to how it was (sent, or still a draft), with the paid date and "PAID" removed. */
export async function markUnpaid(db: Db, eng: Engineer, id: string, backTo: 'draft' | 'sent'): Promise<void> {
  mustBeOn(eng);
  const d = await mustGetInvoice(db, eng, id);
  if (d.status !== 'paid') return;
  const c = invoiceContent(d);
  await save(db, eng, id, buildContent(c.lines, c.vat, c.dueDate, whoOf(c)), { status: backTo === 'draft' ? 'draft' : 'sent' });
}

/** Cancel this invoice and start a new draft with the same lines, ready to change and send. */
export async function reissueInvoice(db: Db, eng: Engineer, id: string, clock: Clock): Promise<Document> {
  mustBeOn(eng);
  const d = await mustGetInvoice(db, eng, id);
  const c = invoiceContent(d);
  if (!c.customerId) throw new InvoiceError('This invoice has no customer to copy');
  await voidDocument(db, eng, id, clock);
  return createInvoice(db, eng, { customerId: c.customerId, propertyId: c.propertyId, jobAddress: c.jobAddress, lines: c.lines }, clock);
}

export interface Money { drafts: Document[]; unpaid: Document[]; overdue: Document[]; paid: Document[]; owedPence: number }

export async function listInvoices(db: Db, engId: string, clock: Clock): Promise<Money> {
  const all = await withTenant(db, engId, (tx) => tx.select().from(documents).where(eq(documents.type, 'invoice')));
  const newest = (a: Document, b: Document) => b.createdAt.getTime() - a.createdAt.getTime();
  const due = (d: Document) => invoiceContent(d).dueDate;
  const sent = all.filter((d) => d.status === 'sent');
  const overdue = sent.filter((d) => isOverdue(due(d), clock.now())).sort((a, b) => due(a).localeCompare(due(b)));
  return {
    drafts: all.filter((d) => d.status === 'draft').sort(newest),
    overdue,
    unpaid: sent.filter((d) => !overdue.includes(d)).sort((a, b) => due(a).localeCompare(due(b))),
    paid: all.filter((d) => d.status === 'paid').sort(newest),
    owedPence: sent.reduce((s, d) => s + invoiceContent(d).totalPence, 0),
  };
}

/** Days between two London dates (YYYY-MM-DD). */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/**
 * Text the customer a polite reminder with their private link to the invoice. Only for a sent, unpaid invoice that is
 * past its due date. Wording is the editable `invoiceReminder` template.
 */
export async function sendInvoiceReminder(db: Db, p: Providers, eng: Engineer, id: string, clock: Clock, opts: { auto?: boolean } = {}): Promise<{ ok: boolean; error?: string }> {
  mustBeOn(eng);
  const d = await mustGetInvoice(db, eng, id);
  const c = invoiceContent(d);
  if (d.status !== 'sent') return { ok: false, error: d.status === 'paid' ? 'This invoice is already paid' : 'Send the invoice first' };
  if (!isOverdue(c.dueDate, clock.now())) return { ok: false, error: `This invoice isn’t overdue yet (due ${longDate(c.dueDate)})` };
  if (!d.customerPhone) return { ok: false, error: 'No mobile number for this customer' };
  if (await isOptedOut(db, eng.id, d.customerPhone)) return { ok: false, error: 'This customer has asked not to get texts' };
  const today = dueDate(clock.now(), 0);
  const token = d.shareToken ?? randomBytes(24).toString('base64url');
  const body = render(eng, 'invoiceReminder', { number: d.number, amount: formatMoney(c.totalPence), due: longDate(c.dueDate), link: shareUrl(token) });
  try {
    const { sid } = await p.messenger.send({ from: eng.businessNumber, to: d.customerPhone, body });
    await recordOutbound(db, eng, null, 'invoice_reminder', d.customerPhone, body, sid);
  } catch (e) {
    console.error('Sending an invoice reminder failed:', (e as Error).message);
    return { ok: false, error: 'It didn’t send. Please try again.' };
  }
  await save(db, eng, id, { ...c, remindedAt: today, ...(opts.auto ? { autoRemindedAt: today } : {}) }, d.shareToken ? {} : { shareToken: token });
  return { ok: true };
}

/**
 * Cron job: for engineers who switched on automatic reminders, text once for each invoice that is 7 days past its due date.
 * At most one automatic reminder per invoice, however often this runs. Returns texts sent.
 */
export async function runInvoiceReminders(db: Db, p: Providers, clock: Clock): Promise<number> {
  const today = dueDate(clock.now(), 0);
  let sent = 0;
  for (const eng of await db.select().from(engineers)) {
    if (!eng.settings.invoice?.autoReminder || !isFeatureOn(eng, 'invoices') || !isFeatureOn(eng, 'paperwork')) continue;
    const sentInvoices = await withTenant(db, eng.id, (tx) => tx.select().from(documents).where(and(eq(documents.type, 'invoice'), eq(documents.status, 'sent'))));
    for (const d of sentInvoices) {
      const c = invoiceContent(d);
      if (c.autoRemindedAt || daysBetween(c.dueDate, today) < AUTO_REMINDER_DAYS) continue;
      // Claim it first, so a failed text or an overlapping run can never send a second one.
      await save(db, eng, d.id, { ...c, autoRemindedAt: today });
      const r = await sendInvoiceReminder(db, p, eng, d.id, clock, { auto: true });
      if (r.ok) sent++;
    }
  }
  return sent;
}
