import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { dayLabel } from '@/domain/booking';
import { londonDate, systemClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { listRouteDays } from '@/server/route-day';
import { listContracts } from '@/server/contracts';
import { JOB_TYPES } from '@/domain/route-day';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { createRouteDayAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Route day' };

const field = 'mt-1 block min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base';

/** RD: Route day – today's (or any day's) list of addresses, and a new list in. */
export default async function RouteDaysPage({ searchParams }: { searchParams: Promise<{ error?: string; day?: string }> }) {
  const { error, day: askedDay } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'routeDay')) notFound();
  const db = await getDb();
  const days = await listRouteDays(db, eng);
  const contracts = await listContracts(db, eng);
  const today = londonDate(systemClock.now());
  const forDay = askedDay && /^\d{4}-\d{2}-\d{2}$/.test(askedDay) ? askedDay : today;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Add a list of addresses" sub="A contractor’s list for one day, put in a sensible order" back={askedDay ? { href: `/inbox/jobs/day/${forDay}`, label: forDay === today ? 'Today' : dayLabel(forDay) } : { href: '/inbox/jobs', label: 'Diary' }} />
      {error && <p role="alert" className="mx-[18px] mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}

      {days.length > 0 && (
        <section aria-labelledby="days" className="pt-4">
          <h2 id="days" className="px-[18px] pb-2 font-cond text-[22px] font-semibold">Recent lists</h2>
          <ul className="border-y border-steel bg-white" data-testid="route-days">
            {days.map((d) => (
              <li key={d.id} className="border-b border-steel last:border-0">
                <Link href={`/inbox/route/${d.id}`} className="flex min-h-[64px] items-center justify-between gap-3 px-[18px] py-2">
                  <span><b className="block font-cond text-[20px]">{d.day === today ? 'Today' : dayLabel(d.day)}{d.title ? ` · ${d.title}` : ''}</b>
                    <span className="text-dim">{d.stops} stops · {d.left ? `${d.left} to go` : 'all finished ✓'}</span></span>
                  <span className="text-dim">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="new" className="px-[18px] pt-6">
        <h2 id="new" className="font-cond text-[22px] font-semibold">New list for {forDay === today ? 'today' : dayLabel(forDay)}</h2>
        <p className="mt-1 text-dim">Paste the addresses, one per line, or pick the CSV or text file you were sent. Put <b>AM</b> or <b>PM</b> (or 9-1 / 1-6) anywhere on a line.</p>
        <form action={createRouteDayAction} className="mt-3 space-y-4 rounded-[12px] bg-white p-4" data-testid="new-route-day">
          <label className="block font-semibold">Addresses
            <textarea name="list" rows={7} placeholder={'14 Midmoor Road, SW12 0EN, AM\n3 Ramsden Road, SW12 8QX, PM\n…'} className="mt-1 block w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 font-mono text-[14px]" />
          </label>
          <label className="block font-semibold">…or a file <span className="font-normal text-dim">(CSV or text)</span>
            <input type="file" name="file" accept=".csv,.txt,text/csv,text/plain" className="mt-1 block w-full text-base" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-semibold">Day<input type="date" name="day" defaultValue={forDay} className={field} /></label>
            <label className="block font-semibold">Start from<input name="start" defaultValue={eng.basePostcode} autoCapitalize="characters" className={`${field} uppercase`} /></label>
          </div>
          {contracts.length > 0 && (
            <div className="grid grid-cols-2 gap-3" data-testid="list-contract">
              <label className="block font-semibold">Contract
                <select name="contract" defaultValue={contracts[0].id} className={field}>
                  {contracts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value="">None – my own list</option>
                </select>
              </label>
              <label className="block font-semibold">Mostly
                <select name="jobType" defaultValue="lgsr" className={field}>
                  {JOB_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <p className="col-span-2 -mt-1 text-[14px] text-dim">A line that says <b>repair</b> or <b>service</b> is priced as that. Phone numbers on the list are never kept – addresses and job numbers only.</p>
            </div>
          )}
          <label className="block font-semibold">Name it <span className="font-normal text-dim">(optional)</span><input name="title" placeholder="e.g. Balham meters" className={field} /></label>
          <button className="min-h-14 w-full rounded-[12px] bg-van font-cond text-[22px] font-bold text-white">Plan my day</button>
        </form>
      </section>
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
