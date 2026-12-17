/**
 * N2: where a job is up to, and the one next thing to do. Pure – the job page passes what it already loaded.
 * Progress line: Booked → On site → Paperwork → Paid.
 */
export type JobStage = 'new' | 'booked' | 'onSite' | 'paperwork' | 'paid' | 'done';

export const STEPS = [
  { stage: 'booked', label: 'Booked' },
  { stage: 'onSite', label: 'On site' },
  { stage: 'paperwork', label: 'Paperwork' },
  { stage: 'paid', label: 'Paid' },
] as const;

const RECORD_TYPES = ['gas_safety_record', 'service_record', 'warning_notice'];
export const isRecord = (d: { type: string }) => RECORD_TYPES.includes(d.type);

export interface StageEnquiry { status: string }
export interface StageBooking { startAt: Date; onMyWayAt: Date | null }
export interface StageDoc { type: string; status: string }

/**
 * Closed (Done / Not for me) → done. A paid invoice → paid. A finished record or a sent invoice → paperwork.
 * On my way sent, the booked time reached, or paperwork started → on site. Booked → booked. Otherwise new.
 */
export function jobStage(e: StageEnquiry, b: StageBooking | null, docs: StageDoc[], now: Date): JobStage {
  if (e.status === 'done' || e.status === 'declined') return 'done';
  const live = docs.filter((d) => d.status !== 'void');
  if (live.some((d) => d.type === 'invoice' && d.status === 'paid')) return 'paid';
  if (live.some((d) => d.status !== 'draft')) return 'paperwork';
  if (live.length > 0) return 'onSite';
  if (b && (b.onMyWayAt || b.startAt <= now)) return 'onSite';
  if (b) return 'booked';
  return 'new';
}

/** How far along the progress line: -1 nothing yet, 0 Booked … 3 Paid. Done counts as the whole line. */
export function stepIndex(stage: JobStage): number {
  if (stage === 'new') return -1;
  if (stage === 'done') return STEPS.length - 1;
  return STEPS.findIndex((s) => s.stage === stage);
}

export interface NextContext {
  id: string;
  /** A gas smell not yet marked "Made safe – carry on": only Call now and Done. */
  gasLocked: boolean;
  /** The booking is today (so On my way, not Directions). */
  today: boolean;
  onMyWayOn: boolean;
  /** Where Directions go (address and postcode); null hides it. */
  directions: string | null;
  paperworkOn: boolean;
  certificatesOn: boolean;
  invoicesOn: boolean;
  /** The finished record or invoice on this job, if any (opened by Share / See the invoice). */
  invoiceId: string | null;
  customerId: string | null;
}

export type NextAction =
  | { kind: 'call'; label: string }
  | { kind: 'link'; label: string; href: string; external?: boolean }
  | { kind: 'onMyWay'; label: string }
  | { kind: 'done'; label: string }
  | { kind: 'none'; label: string };

/** The one big button for the stage. Never links to a page whose feature is switched off. */
export function nextAction(stage: JobStage, c: NextContext): NextAction {
  if (c.gasLocked) return { kind: 'call', label: 'Call now' };
  switch (stage) {
    case 'new':
      return { kind: 'call', label: 'Call back' };
    case 'booked':
      if (c.today && c.onMyWayOn) return { kind: 'onMyWay', label: 'On my way' };
      if (c.directions) return { kind: 'link', label: 'Directions', href: c.directions, external: true };
      return { kind: 'call', label: 'Call back' };
    case 'onSite':
      if (c.paperworkOn && (c.certificatesOn || c.invoicesOn)) return { kind: 'link', label: 'Start the paperwork', href: `/inbox/${c.id}/paperwork` };
      return { kind: 'done', label: 'Job complete' };
    case 'paperwork':
      if (c.invoiceId && c.paperworkOn && c.invoicesOn) return { kind: 'link', label: 'See the invoice', href: `/inbox/invoices/${c.invoiceId}` };
      if (c.customerId && c.paperworkOn && c.invoicesOn) return { kind: 'link', label: 'Make the invoice', href: `/inbox/invoices/new?customer=${c.customerId}` };
      return { kind: 'done', label: 'Job complete' };
    case 'paid':
      return { kind: 'done', label: 'Job complete' };
    case 'done':
      return { kind: 'none', label: 'All done ✓' };
  }
}

/** The documents that belong to this job: for its saved customer, made since the enquiry came in. */
export function docsForJob<D extends { content: Record<string, unknown>; createdAt: Date }>(docs: D[], customerId: string | null, since: Date): D[] {
  if (!customerId) return [];
  return docs.filter((d) => d.content.customerId === customerId && d.createdAt >= since);
}
