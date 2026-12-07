/** L4: tasks on a job and read-only links for landlords, agents and others. Pure rules only. */

export const MAX_TASKS = 20;
export const MAX_VIEWERS = 5;
/** A viewer's link keeps working this long after the job is complete (certificates are needed for sales and audits). */
export const VIEWER_MONTHS_AFTER_DONE = 12;

export const ROLES = ['landlord', 'agent', 'council', 'homeowner', 'solicitor', 'estate_agent'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  landlord: 'Landlord',
  agent: 'Letting agent',
  council: 'Council / housing association',
  homeowner: 'Homeowner',
  solicitor: 'Solicitor',
  estate_agent: 'Estate agent',
};

export const isRole = (s: string): s is Role => (ROLES as readonly string[]).includes(s);

export interface RoleSees {
  prices: 'if_bill_payer' | false;
  tenant: boolean;
  photos: boolean;
  /** 'all' = certificates and warning notices; 'certificates' = certificates only. */
  documents: 'all' | 'certificates';
}

/** Who sees what. The status timeline is for everyone. */
export const ROLE_SEES: Record<Role, RoleSees> = {
  landlord: { prices: 'if_bill_payer', tenant: true, photos: true, documents: 'all' },
  agent: { prices: 'if_bill_payer', tenant: true, photos: true, documents: 'all' },
  council: { prices: 'if_bill_payer', tenant: true, photos: true, documents: 'all' },
  homeowner: { prices: 'if_bill_payer', tenant: false, photos: true, documents: 'all' },
  solicitor: { prices: false, tenant: false, photos: false, documents: 'certificates' },
  estate_agent: { prices: false, tenant: false, photos: false, documents: 'certificates' },
};

/** Document types each level may see. Invoices are never in this list (they are "prices"). */
export const DOCUMENT_TYPES_FOR: Record<RoleSees['documents'], string[]> = {
  all: ['gas_safety_record', 'service_record', 'warning_notice'],
  certificates: ['gas_safety_record', 'service_record'],
};

const MONTH_MS = 30.44 * 86_400_000;

/** A viewer link works until Gary removes it, or 12 months after the job is complete. */
export function viewerLinkLive(v: { revokedAt: Date | null }, jobDoneAt: Date | null, now: Date): boolean {
  if (v.revokedAt) return false;
  if (jobDoneAt && now.getTime() - jobDoneAt.getTime() > VIEWER_MONTHS_AFTER_DONE * MONTH_MS) return false;
  return true;
}

export interface TimelineStep { label: string; at: Date | null }

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * The job's progress in plain steps, in this order: Job received → Booked for {date} → In progress →
 * {trade} done (one per finished guest task) → Certificates issued → Complete. `at` is null for steps still to come.
 */
export function timelineFor(input: {
  receivedAt: Date;
  bookedDate: string | null;
  today: string;
  startedAt: Date | null;
  tasksDone: { trade: string; at: Date }[];
  certificatesAt: Date | null;
  completeAt: Date | null;
}): TimelineStep[] {
  const steps: TimelineStep[] = [{ label: 'Job received', at: input.receivedAt }];
  if (input.bookedDate) steps.push({ label: `Booked for ${dayLabel(input.bookedDate)}`, at: input.receivedAt });
  const started = input.startedAt ?? (input.bookedDate && input.bookedDate <= input.today ? new Date(`${input.bookedDate}T08:00:00Z`) : null);
  steps.push({ label: 'In progress', at: started });
  for (const t of input.tasksDone) steps.push({ label: `${t.trade} done`, at: t.at });
  steps.push({ label: 'Certificates issued', at: input.certificatesAt });
  steps.push({ label: 'Complete', at: input.completeAt });
  return steps;
}
