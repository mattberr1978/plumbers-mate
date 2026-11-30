import Link from 'next/link';

/** Inbox / Jobs switch under the header. Only rendered when Book it is on. */
export function InboxTabs({ active }: { active: 'inbox' | 'jobs' }) {
  const tab = (on: boolean) => `flex min-h-12 flex-1 items-center justify-center text-base font-bold ${on ? 'border-b-4 border-orange-600 text-slate-900' : 'border-b-4 border-transparent text-slate-500'}`;
  return (
    <nav aria-label="Inbox or jobs" className="flex bg-white shadow-sm">
      <Link href="/inbox" aria-current={active === 'inbox' ? 'page' : undefined} className={tab(active === 'inbox')}>Inbox</Link>
      <Link href="/inbox/jobs" aria-current={active === 'jobs' ? 'page' : undefined} className={tab(active === 'jobs')}>Jobs</Link>
    </nav>
  );
}
