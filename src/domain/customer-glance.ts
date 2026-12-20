// UX5: the one-line summary at the top of a customer's page, and which folded sections start open.
import type { CustomerKind } from './customer';
import { gasCheckBadge } from './layout-hubs';

export interface GlanceInput {
  kind: CustomerKind;
  properties: number;
  /** Each property's next gas check date (YYYY-MM-DD); empty when certificates are off. */
  dueDates: (string | null | undefined)[];
  /** Sent, unpaid invoices; 0 when invoices are off. */
  owedPence: number;
  /** London date, YYYY-MM-DD. */
  today: string;
}

/** £120 for whole pounds, £50.50 otherwise. */
export const shortMoney = (pence: number) =>
  `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: pence % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** 21 Dec this year, 1 Nov 2027 for another year. */
function shortDate(iso: string, today: string): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', timeZone: 'UTC', ...(iso.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) };
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', opts);
}

/**
 * "3 properties · next check due 21 Dec · £120 owed". Properties open by default when a gas check is due or overdue (or
 * a landlord has no property yet – the add button is in there); Invoices open when money is owed.
 */
export function customerGlance(i: GlanceInput): { line: string; open: { properties: boolean; invoices: boolean } } {
  const contractor = i.kind === 'contractor';
  const needsProperty = i.properties === 0 && i.kind !== 'homeowner';
  const parts: string[] = [];
  if (needsProperty) parts.push(contractor ? 'No job addresses yet' : 'No properties yet');
  else if (i.properties > 0) parts.push(`${i.properties} ${contractor ? (i.properties === 1 ? 'job address' : 'job addresses') : (i.properties === 1 ? 'property' : 'properties')}`);
  const dates = i.dueDates.filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const badge = gasCheckBadge(dates, i.today);
  if (dates.length) parts.push(badge === 'overdue' ? `gas check was due ${shortDate(dates[0], i.today)}` : `next check due ${shortDate(dates[0], i.today)}`);
  if (i.owedPence > 0) parts.push(`${shortMoney(i.owedPence)} owed`);
  return { line: parts.join(' · '), open: { properties: needsProperty || badge !== null, invoices: i.owedPence > 0 } };
}
