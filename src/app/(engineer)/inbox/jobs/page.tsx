import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { listJobs } from '@/server/jobs';
import { requireEngineer } from '@/server/session';
import { InboxTabs } from '@/components/inbox/tabs';
import { TravelPill } from '@/components/inbox/bits';
import { travelBand } from '@/domain/travel';
import { logoutAction } from '../../login/actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Jobs' };

export default async function JobsPage() {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'bookIt')) redirect('/inbox');
  const db = await getDb();
  const days = await listJobs(db, eng, systemClock);

  return (
    <main className="mx-auto min-h-dvh max-w-lg bg-slate-50">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-slate-900 px-4 py-3 text-white">
        <div>
          <h1 className="text-lg font-bold">{eng.businessName}</h1>
          <p className="text-sm text-slate-300">Jobs this week</p>
        </div>
        <form action={logoutAction}><button className="text-sm text-slate-300 underline">Log out</button></form>
      </header>
      <InboxTabs active="jobs" />
      {days.length === 0 ? (
        <p className="p-8 text-center text-slate-500">Nothing booked yet</p>
      ) : (
        <div data-testid="jobs-list">
          {days.map((d) => (
            <section key={d.date} aria-labelledby={`day-${d.date}`}>
              <h2 id={`day-${d.date}`} className="bg-slate-200 px-4 py-2 text-sm font-bold uppercase tracking-wide text-slate-700">{d.label}</h2>
              <ul className="divide-y divide-slate-200">
                {d.jobs.map((j) => (
                  <li key={j.bookingId}>
                    <Link href={`/inbox/${j.enquiryId}`} className="flex min-h-16 items-center gap-3 bg-white px-4 py-3 active:bg-slate-100">
                      <span className="w-20 shrink-0 text-base font-bold text-slate-900">{j.when}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{j.name}</div>
                        <div className="truncate text-sm text-slate-700">{j.jobLabel}</div>
                        {j.area && <div className="truncate text-xs text-slate-500">{j.area}</div>}
                      </div>
                      {j.travelMinutes !== null && <TravelPill band={travelBand(j.travelMinutes, eng.settings)} minutes={j.travelMinutes} />}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
