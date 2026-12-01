import type { JobType } from './types';

export interface SeenBefore {
  count: number;
  lastId: string;
  lastJobType: JobType | null;
  lastAt: Date;
}

const WORDS: Record<JobType, string> = { no_heat: 'no heating', service_cert: 'service', install: 'new boiler', plumbing: 'plumbing', other: 'other job' };

/** "Seen before · 2 jobs · last: service, Mar 2026" */
export function seenBeforeNote(s: SeenBefore): string {
  const month = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'Europe/London' }).format(s.lastAt);
  const last = s.lastJobType ? `${WORDS[s.lastJobType]}, ${month}` : month;
  return `Seen before · ${s.count} ${s.count === 1 ? 'job' : 'jobs'} · last: ${last}`;
}
