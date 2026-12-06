import Link from 'next/link';

/** J2: "+ New job" in the header of the Jobs tab and the Inbox – work that came in outside the app. */
export function NewJobButton({ from }: { from?: 'inbox' }) {
  return (
    <Link href={`/inbox/jobs/new${from ? `?from=${from}` : ''}`} className="inline-flex min-h-11 shrink-0 items-center rounded-[12px] bg-accent px-3.5 text-base font-bold text-van" data-testid="new-job">
      + New job
    </Link>
  );
}
