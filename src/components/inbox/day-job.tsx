import Link from 'next/link';
import type { DayJob } from '@/server/day-jobs';
import { PRIVATE_TAG } from '@/server/day-jobs';

/** Private or the contractor's name: a small chip, so a job says whose it is without being split off from the rest. */
export function JobTag({ tag, testId = 'job-tag' }: { tag: string; testId?: string }) {
  const own = tag === PRIVATE_TAG;
  // "Meridian Heating (demo)" → "Meridian": the first word is enough to tell contractors apart, and keeps the row's address whole.
  const short = own ? tag : tag.replace(/\(.*?\)/g, '').trim().split(/\s+/)[0] || tag;
  return <span data-testid={testId} data-kind={own ? 'private' : 'contract'} title={tag} className={`inline-block max-w-[8rem] shrink-0 truncate rounded-full px-2 py-px align-[1px] text-[13px] leading-[18px] font-semibold ${own ? 'bg-enamel text-van' : 'bg-cold-soft text-cold-ink'}`}>{short}</span>;
}

const smallBtn = 'flex min-h-11 shrink-0 items-center justify-center rounded-[12px] bg-enamel px-3 text-[15px] font-semibold text-van active:opacity-80';

/** One job on a day – own or contract, the same row: who or where, the tag, time and what it is, then › or ✓. */
export function DayJobRow({ j, n, directions = true, leg }: { j: DayJob; n?: number; directions?: boolean; /** The drive to it ("12 min drive"), on the day page. */ leg?: string }) {
  const finished = j.done || j.noAccess;
  return (
    <li id={n ? `stop-${n}` : undefined} data-testid={j.kind === 'private' ? 'round-stop' : 'contract-job'} data-kind={j.kind} className="flex items-center pr-4">
      <Link href={j.href} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 active:bg-enamel">
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[17px] leading-snug font-semibold ${finished ? 'text-dim' : 'text-van'}`}>{j.title}</span>
          <span className="block truncate text-[15px] leading-snug text-dim"><JobTag tag={j.tag} /> {j.sub}{leg !== undefined && <> · <span data-testid={j.kind === 'private' ? 'round-leg' : 'job-leg'}>{leg}</span></>}</span>
        </span>
        {j.done ? <span className="shrink-0 text-[15px] font-semibold text-go" data-testid="stop-done">Done ✓</span>
          : j.noAccess ? <span className="shrink-0 text-[15px] font-semibold text-alarm">No access</span>
          : <span aria-hidden className="shrink-0 pr-2 text-[20px] leading-none text-steel">›</span>}
      </Link>
      {directions && !finished && <a href={j.directionsUrl} target="_blank" rel="noreferrer" className={smallBtn} data-testid="stop-directions">Directions</a>}
    </li>
  );
}
