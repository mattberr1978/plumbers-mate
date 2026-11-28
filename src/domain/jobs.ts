import type { JobType } from './types';

const DIGITS: Record<string, JobType> = { '1': 'no_heat', '2': 'service_cert', '3': 'install', '4': 'plumbing', '5': 'other' };

export const JOB_LABELS: Record<JobType, string> = {
  no_heat: 'No heating or hot water',
  service_cert: 'Boiler service or landlord gas safety certificate',
  install: 'New boiler / boiler quote',
  plumbing: 'Other plumbing',
  other: 'Anything else',
};

const URGENCY: Record<JobType, 1 | 2 | 3 | 4 | 5> = { no_heat: 1, install: 2, service_cert: 3, plumbing: 4, other: 5 };

export function jobTypeFromDigit(d: string): JobType | null {
  return DIGITS[d.trim()] ?? null;
}

export function urgencyOf(j: JobType | null | undefined): 1 | 2 | 3 | 4 | 5 {
  return j ? URGENCY[j] : 5;
}

export function isJobType(v: unknown): v is JobType {
  return typeof v === 'string' && v in URGENCY;
}
