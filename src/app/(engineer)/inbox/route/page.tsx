import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { dayLabel } from '@/domain/booking';
import { addDays } from '@/domain/rebook';
import { londonDate, londonParts, systemClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { listRouteDays } from '@/server/route-day';
import { listContracts } from '@/server/contracts';
import { JOB_TYPES } from '@/domain/route-day';
import { requireEngineer } from '@/server/session';
import { listHome } from '@/server/today';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { FoldRow, Group, Row, primaryBtn } from '@/components/ui/grouped';
import { createRouteDayAction } from './actions';
import ListMaker from './list-maker';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Route day' };

const field = 'mt-1 block min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base';

function DayRow({ d, today }: { d: Awaited<ReturnType<typeof listRouteDays>>[number]; today: string }) {
  return <Row href={`/inbox/route/${d.id}`} title={`${d.day === today ? 'Today' : dayLabel(d.day)}${d.title ? ` · ${d.title}` : ''}`} sub={`${d.stops} stops`} value={d.left ? `${d.left} to go` : 'all finished ✓'} tone={d.left ? 'normal' : 'go'} />;
}

/** RD: Route day – today's (or any day's) list of addresses, and a new list in. */
export default async function RouteDaysPage({ searchParams }: { searchParams: Promise<{ error?: string; day?: string; new?: string }> }) {
  const { error, day: askedDay, new: isNew } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'routeDay')) notFound();
  const db = await getDb();
  const days = await listRouteDays(db, eng);
  const contracts = await listContracts(db, eng);
  const today = londonDate(systemClock.now());
  const forDay = askedDay && /^\d{4}-\d{2}-\d{2}$/.test(askedDay) ? askedDay : today;
  const onDay = listHome(eng, forDay, today, forDay === today ? 'Today' : dayLabel(forDay));
  const home = askedDay || onDay.tab === 'today' ? onDay : { back: { href: '/inbox/jobs', label: 'Diary' }, tab: 'jobs' as const };

  if (isFeatureOn(eng, 'listCheck')) {
    const now = systemClock.now();
    // The contract on the last list is most likely the one for this list too.
    const usual = contracts.find((c) => c.id === days[0]?.contractId) ?? contracts[0];
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <ListMaker
          error={error} focus={isNew === '1'} today={today} tomorrow={addDays(today, 1)} asked={forDay === askedDay ? forDay : null}
          afterNoon={londonParts(now).minutes >= 12 * 60} start={eng.basePostcode} contracts={contracts.map((c) => ({ id: c.id, name: c.name }))} contract={usual?.id ?? ''}
          back={home.back}
        >
          {days.length > 0 && (
            <Group title="Recent lists" testId="route-days-group">
              <ul data-testid="route-days" className="divide-y divide-hairline">
                {days.slice(0, 3).map((d) => <li key={d.id}><DayRow d={d} today={today} /></li>)}
              </ul>
              {days.length > 3 && <FoldRow title="Older lists" count={days.length - 3}><ul className="divide-y divide-hairline">{days.slice(3).map((d) => <li key={d.id}><DayRow d={d} today={today} /></li>)}</ul></FoldRow>}
            </Group>
          )}
        </ListMaker>
        <AppTabs eng={eng} active={home.tab} />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Add a list of addresses" sub="A contractor’s list for one day, put in a sensible order" back={home.back} />
      {error && <p role="alert" className="mx-4 mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}

      {days.length > 0 && (
        <Group title="Recent lists" testId="route-days-group">
          <ul data-testid="route-days" className="divide-y divide-steel/70">
            {days.map((d) => (
              <li key={d.id}>
                <DayRow d={d} today={today} />
              </li>
            ))}
          </ul>
        </Group>
      )}

      <Group>
        <FoldRow testId="new-list-fold" title={`New list for ${forDay === today ? 'today' : dayLabel(forDay)}`} sub="Paste the addresses or pick a file" open={days.length === 0 || !!error || isNew === '1'}>
          <div className="px-4 pt-3">
            <p className="text-[15px] text-dim">Paste the addresses, one per line, or pick the CSV or text file you were sent. Put <b>AM</b> or <b>PM</b> (or 9-1 / 1-6) anywhere on a line.</p>
          </div>
          <form action={createRouteDayAction} className="space-y-4 p-4" data-testid="new-route-day">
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
                <p className="col-span-2 -mt-1 text-[15px] text-dim">A line that says <b>repair</b> or <b>service</b> is priced as that. Phone numbers on the list are never kept – addresses and job numbers only.</p>
              </div>
            )}
            <label className="block font-semibold">Name it <span className="font-normal text-dim">(optional)</span><input name="title" placeholder="e.g. Balham meters" className={field} /></label>
            <button className={primaryBtn}>Plan my day</button>
          </form>
        </FoldRow>
      </Group>
      <AppTabs eng={eng} active={home.tab} />
    </main>
  );
}
