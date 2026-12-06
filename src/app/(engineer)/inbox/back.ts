/**
 * Where "‹ Back" goes. Each place has one name, the same words as the row you tap to get there.
 * Pages that can be reached from more than one place take `?from=<place>` so back returns where you came from.
 */
export const PLACES = {
  paperwork: { href: '/inbox/paperwork', label: 'Paperwork' },
  invoices: { href: '/inbox/invoices', label: 'Invoices' },
  records: { href: '/inbox/certificates', label: 'Gas safety records' },
  sent: { href: '/inbox/documents', label: 'Everything you’ve sent' },
  customers: { href: '/inbox/customers', label: 'Customers and landlords' },
  settings: { href: '/inbox/more', label: 'Settings' },
} as const;

export type Place = keyof typeof PLACES;
export type Back = { href: string; label: string };

const isPlace = (from: string | undefined): from is Place => !!from && Object.prototype.hasOwnProperty.call(PLACES, from);

/** The back link for a page you came to `from` somewhere; anything unknown uses `fallback`. */
export function backTo(from: string | undefined, fallback: Place): Back {
  return PLACES[isPlace(from) ? from : fallback];
}

/** Adds `from=<place>` to a link so the next page's back returns here. Unknown places leave the link alone. */
export function withFrom(href: string, from: string | undefined): string {
  if (!isPlace(from)) return href;
  return `${href}${href.includes('?') ? '&' : '?'}from=${from}`;
}

/** A sent document goes back to its own list (Invoices or Gas safety records), or Everything you've sent if opened there. */
export function docBack(type: string, from: string | undefined, on: { invoices: boolean; certificates: boolean }): Back {
  if (from === 'sent') return PLACES.sent;
  if (type === 'invoice' && on.invoices) return PLACES.invoices;
  if (['gas_safety_record', 'service_record', 'warning_notice'].includes(type) && on.certificates) return PLACES.records;
  return PLACES.sent;
}
