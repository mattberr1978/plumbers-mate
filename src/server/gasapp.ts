import { JOB_LABELS } from '@/domain/jobs';
import type { JobType } from '@/domain/types';

export interface GasAppInput {
  customerName?: string | null;
  address?: string | null;
  postcode?: string | null;
  customerPhone?: string | null;
  jobType?: JobType | null;
  boilerMake?: string | null;
  summary?: string | null;
  /** Plain-words booking, e.g. "Tue 1 Dec, morning". */
  booked?: string | null;
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** +447700900813 → 07700 900813, the way it's typed into GasApp. Other numbers are left as stored. */
function ukDisplay(phone: string): string {
  const m = /^\+44(\d{10})$/.exec(phone);
  return m ? `0${m[1].slice(0, 4)} ${m[1].slice(4)}` : phone;
}

/**
 * The customer's details as plain text, in the order GasApp asks for them
 * (Name / Address / Postcode / Contact number, then job details and notes). Empty fields are left out.
 * Built on the server from this engineer's own enquiry; nothing is sent anywhere.
 */
export function gasAppText(i: GasAppInput): string {
  const lines: string[] = [];
  const add = (label: string, v: string | null | undefined) => { const t = clean(v); if (t) lines.push(`${label}: ${t}`); };
  add('Name', i.customerName);
  const addr = (i.address ?? '').split(/[,\n]+/).map(clean).filter(Boolean);
  if (addr.length) { lines.push(`Address: ${addr[0]}`, ...addr.slice(1)); }
  add('Postcode', i.postcode);
  add('Contact number', i.customerPhone ? ukDisplay(i.customerPhone) : null);
  add('Job type', i.jobType ? JOB_LABELS[i.jobType] : null);
  add('Boiler', i.boilerMake);
  const summary = clean(i.summary).replace(/[.\s]+$/, '');
  const booked = clean(i.booked);
  add('Notes', [summary, booked ? `Booked: ${booked}` : ''].filter(Boolean).join('. '));
  return lines.join('\n');
}
