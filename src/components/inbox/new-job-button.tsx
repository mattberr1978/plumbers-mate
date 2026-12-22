import Link from 'next/link';

/** J2: "+ New job" in the header of the Jobs tab and the Inbox – work that came in outside the app. */
export function NewJobButton({ from }: { from?: 'inbox' }) {
  return (
    <Link href={`/inbox/jobs/new${from ? `?from=${from}` : ''}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-white px-4 text-[17px] font-semibold text-cold-ink active:opacity-80" data-testid="new-job">
      + New job
    </Link>
  );
}
