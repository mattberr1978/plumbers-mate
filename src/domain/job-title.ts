import { JOB_LABELS } from './jobs';
import type { JobType, PhoneKind } from './types';

/** The big name on a job: their name, else where they are, else what we know about the number. */
export function callerTitle(e: { customerName: string | null; phoneKind: PhoneKind | null; outcode: string | null; postcode: string | null }): string {
  const name = e.customerName?.trim();
  if (name) return name;
  if (e.phoneKind === 'withheld') return 'Withheld number';
  if (e.outcode) return `Caller in ${e.outcode}`;
  return 'No name given';
}

/** The small line above the name: the problem. A gas smell always comes first. */
export function problemTitle(e: { jobType: JobType | null; flags: readonly string[] }): string {
  if (e.flags.includes('gas_smell')) return 'Gas smell';
  return e.jobType ? JOB_LABELS[e.jobType] : 'Enquiry';
}
