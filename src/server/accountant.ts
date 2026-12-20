/**
 * X1: "Send to my accountant" – the invoices in a month or tax year as a CSV and a one-page PDF summary.
 * Behind `accountantExport` (and invoices); with it off nothing here runs.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { documents, type Engineer } from '@/db/schema';
import { exportFileName, inPeriod, monthlyTotals, toCsv, type ExportRow, type Period } from '@/domain/accountant';
import { DEFAULT_BUSINESS } from '@/domain/business';
import { isOverdue } from '@/domain/invoices';
import { londonDate, type Clock } from '@/domain/time';
import { renderAccountantPdf } from '@/lib/pdf/accountant';
import { getBusinessDetails } from './business';
import { isFeatureOn } from './features';
import { invoiceContent } from './invoices';

export class AccountantError extends Error {}

export const canExport = (eng: Pick<Engineer, 'settings'>) => isFeatureOn(eng, 'accountantExport') && isFeatureOn(eng, 'invoices');

/** Every sent or paid invoice (drafts aren't invoiced yet; cancelled ones don't count), oldest first. */
async function allRows(db: Db, eng: Engineer, clock: Clock): Promise<ExportRow[]> {
  if (!canExport(eng)) throw new AccountantError('Send to my accountant is switched off');
  const docs = await withTenant(db, eng.id, (tx) => tx.select().from(documents).where(and(eq(documents.type, 'invoice'), inArray(documents.status, ['sent', 'paid']))));
  const now = clock.now();
  return docs.map((d): ExportRow => {
    const c = invoiceContent(d);
    const paid = d.status === 'paid';
    return {
      number: d.number,
      // The issue date printed on the invoice.
      date: londonDate(d.createdAt),
      customer: c.billToName ?? d.customerName,
      jobAddress: d.propertyAddress ?? '',
      totalPence: c.totalPence,
      paidDate: paid ? (c.paidAt ?? null) : null,
      status: paid ? 'Paid' : isOverdue(c.dueDate, now) ? 'Overdue' : 'Unpaid',
    };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
}

export async function accountantRows(db: Db, eng: Engineer, period: Period, clock: Clock): Promise<ExportRow[]> {
  return (await allRows(db, eng, clock)).filter((r) => inPeriod(r.date, period));
}

/** The last few months' totals for the Invoices page. */
export async function recentMonths(db: Db, eng: Engineer, clock: Clock, n = 6) {
  return monthlyTotals(await allRows(db, eng, clock), clock.now(), n);
}

async function tradingName(db: Db, eng: Engineer) {
  return (await getBusinessDetails(db, eng.id))?.tradingName || eng.businessName;
}

export async function accountantCsv(db: Db, eng: Engineer, period: Period, clock: Clock): Promise<{ csv: string; fileName: string }> {
  const rows = await accountantRows(db, eng, period, clock);
  return { csv: toCsv(rows), fileName: exportFileName(await tradingName(db, eng), period, 'csv') };
}

export async function accountantPdf(db: Db, eng: Engineer, period: Period, clock: Clock): Promise<{ pdf: Uint8Array; fileName: string }> {
  const rows = await accountantRows(db, eng, period, clock);
  const biz = (await getBusinessDetails(db, eng.id)) ?? { ...DEFAULT_BUSINESS, tradingName: eng.businessName };
  const pdf = await renderAccountantPdf(biz, period, rows, londonDate(clock.now()));
  return { pdf, fileName: exportFileName(biz.tradingName || eng.businessName, period, 'pdf') };
}
