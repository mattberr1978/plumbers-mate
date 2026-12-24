import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { dayLabel } from '@/domain/booking';
import { JOB_TYPES, SLOT_HOURS, clockText } from '@/domain/route-day';
import { money } from '@/domain/contract-pay';
import { earlierNoAccess, getContract, nth } from '@/server/contracts';
import { ADDRESS_REMOVED, ROUTE_STOP_RETENTION_DAYS } from '@/domain/retention';
import { londonDate, systemClock } from '@/domain/time';
import { runView, type RunStop } from '@/server/route-day';
import { requireEngineer } from '@/server/session';
import { listHome } from '@/server/today';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { FoldRow, Group, Row, primaryBtn } from '@/components/ui/grouped';
import { callersWaiting, movedOn, tallyOn } from '@/server/tally';
import { copyRouteDayAction } from '../actions';
import { COLOUR, Mark, RunMap, RunResults, SLOT_WORD, Slot, directions, until } from './bits';
import { QuickRun } from './quick-run';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Route day' };

const big = 'flex min-h-[52px] items-center justify-center rounded-[12px] text-[17px] font-semibold';

/** RD: the day as Gary works it – the next stop, PMs worth a knock on the way, the rest in order, and what's done. */
export default async function RouteDayPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ last?: string }> }) {
  const { id } = await params;
  const { last } = await searchParams;
  const eng = await requireEngineer();
  const db = await getDb();
  const v = await runView(db, getProviders(db), eng, id, systemClock);
  if (!v) notFound();
  const { day, next, counts } = v;
  // CW: a contract's list – each finished stop is priced, and earlier no-access visits at the address are shown.
  const contract = await getContract(db, eng, day.contractId);
  const tried = contract ? await earlierNoAccess(db, eng, v.stops) : new Map<string, string[]>();
  const earned = v.stops.reduce((sum, s) => sum + (s.payPence ?? 0), 0);
  const jobWord = (t: string) => JOB_TYPES.find(([k]) => k === t)?.[1] ?? '';
  const cleared = v.stops.some((s) => s.address === ADDRESS_REMOVED);
  const today = londonDate(systemClock.now());
  const when = day.day === today ? 'Today' : dayLabel(day.day);
  const lastStop = last ? v.stops.find((s) => s.id === last && (s.status === 'done' || s.status === 'no_access')) : undefined;
  if (tallyOn(eng)) {
    const [callers, moved] = await Promise.all([callersWaiting(db, eng, systemClock), movedOn(db, eng, v.stops)]);
    return <QuickRun eng={eng} v={v} when={when} past={day.day < today} contract={contract} earned={earned} tried={tried} lastStop={lastStop} callers={callers} moved={moved} />;
  }
  const lateAms = v.order.filter((s) => s.slot === 'am' && s.plan?.late).length;
  const toOne = SLOT_HOURS.am.to - v.now;

  const chanceRow = (s: RunStop) => (
    <li key={s.id} className="flex items-center gap-3 px-4 py-2">
      <Link href={`/inbox/route/${day.id}/stop/${s.id}`} className="min-w-0 flex-1"><b className="block truncate">{s.address.split(',').slice(0, 2).join(',')}</b><span className="text-[15px] text-dim">{s.postcode}</span></Link>
      <Mark s={s} status="done" label="Done" className="min-h-11 rounded-[12px] bg-go px-4 text-[17px] font-semibold text-white" />
    </li>
  );

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={`${when}${day.title ? ` · ${day.title}` : ''}`} back={listHome(eng, day.day, today, when).back}
        sub={<span data-testid="route-counts">{counts.left} to go · {counts.done} done · {counts.noAccess} no access{contract ? <> · <b data-testid="route-earned" className="font-cond text-[22px] text-go">{money(earned)}</b> earned</> : null}</span>} />

      {cleared && <p className="mx-4 mt-3 rounded-[12px] bg-white p-3 text-dim" data-testid="route-cleared">Addresses, notes and photos are removed after {ROUTE_STOP_RETENTION_DAYS} days. What you did and earned is kept.</p>}
      {day.day < today && !cleared && (
        <form action={copyRouteDayAction.bind(null, day.id)} className="mx-4 mt-3 rounded-[12px] bg-white p-3" data-testid="route-again">
          <p className="text-dim">This list was for {dayLabel(day.day)}.</p>
          <button className="mt-2 min-h-12 w-full rounded-[12px] bg-van font-cond text-[20px] font-bold text-white">Start this list again today</button>
        </form>
      )}

      {lastStop && (
        <div role="status" className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-[12px] bg-white p-3">
          <span><b>{lastStop.status === 'done' ? 'Done ✓' : 'No access ✕'}</b> <span className="text-dim">{lastStop.address.split(',')[0]}</span>
            {next && <span className="block text-[15px] text-dim" data-testid="next-up">Next: {next.address.split(',')[0]}{next.plan?.legMinutes != null ? ` – ${next.plan.legMinutes} min` : ''}</span>}</span>
          <Mark s={lastStop} status="todo" label="Undo" className="min-h-11 rounded-[10px] border-2 border-steel px-3 font-bold" />
        </div>
      )}

      {v.fromNine && next && <p className="mx-4 mt-3 text-[15px] text-dim" data-testid="from-nine">Times are planned as if you start at 9am.</p>}
      {!v.fromNine && v.now < SLOT_HOURS.am.to && counts.amLeft > 0 && (
        <p className={`mx-4 mt-3 rounded-[12px] p-3 font-semibold ${lateAms ? 'bg-alarm-soft text-alarm' : 'bg-cold-soft text-cold-ink'}`} data-testid="am-clock">
          {counts.amLeft} AM{counts.amLeft === 1 ? '' : 's'} left · {until(toOne)} to 1pm
          {lateAms > 0 && <span className="block font-normal">{lateAms} won’t make 1pm at this rate – worth a ring to say you’ll be late.</span>}
        </p>
      )}

      {next ? (
        <section aria-labelledby="next" className="mx-4 mt-4 rounded-[12px] bg-white p-4" data-testid="next-stop" id={`stop-${next.id}`}>
          <p id="next" className="flex items-center gap-2 font-cond text-[15px] font-bold tracking-wide text-pipe-ink uppercase">
            Next{next.plan?.legMinutes != null && ` · ${next.plan.legMinutes} min drive`}<Slot s={next} />
            {next.plan && <span className="ml-auto font-app text-[14px] font-normal tracking-normal normal-case text-dim">about {clockText(next.plan.eta)}</span>}
          </p>
          <Link href={`/inbox/route/${day.id}/stop/${next.id}`} className="mt-1 block font-cond text-[30px] leading-tight font-bold text-van">{next.address}</Link>
          {(next.ref || contract) && <p className="text-dim">{[contract && jobWord(next.jobType), next.ref && `Job ${next.ref}`].filter(Boolean).join(' · ')}</p>}
          {tried.get(next.id) && (
            <p className="mt-1 rounded-[10px] bg-ochre-soft px-2.5 py-1.5 text-[15px] font-semibold text-ochre-ink" data-testid="tried-before">
              {nth(tried.get(next.id)!.length + 1)} attempt in {ROUTE_STOP_RETENTION_DAYS} days – no access before on {tried.get(next.id)!.map((d) => dayLabel(d)).join(', ')}
            </p>
          )}
          {next.plan?.early && <p className="mt-1 text-[15px] text-dim">A PM – you’re ahead, so knock and see if they’re in.</p>}
          {next.plan?.late && <p className="mt-1 font-semibold text-alarm">Running late for its {SLOT_WORD[next.slot]} slot.</p>}
          {next.address !== ADDRESS_REMOVED && <a href={directions(next)} className={`${primaryBtn} mt-4`}>Directions</a>}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Mark s={next} status="done" label="Done ✓" className={`${big} bg-go px-1 text-white`} />
            <Link href={`/inbox/route/${day.id}/stop/${next.id}?na=1`} className={`${big} bg-alarm-soft px-1 text-alarm`}>No access</Link>
            <Mark s={next} status="later" label="Later" className={`${big} bg-enamel text-van`} />
          </div>
        </section>
      ) : (
        <section className="mx-4 mt-3 rounded-[16px] bg-white p-5 text-center" data-testid="route-finished">
          <p className="font-cond text-[28px] font-bold">All done ✓</p>
          <p className="text-dim">{counts.done} done · {counts.noAccess} no access{contract ? ` · ${money(earned)} for ${contract.name}` : ''}. Download the results below to send back.</p>
        </section>
      )}

      {v.chance.length > 0 && (
        <Group testId="chance-it">
          <FoldRow title="PMs on your way" sub="Knock if you’re passing" count={v.chance.length} tone="go">
            <ul className="divide-y divide-steel/70">{v.chance.map(chanceRow)}</ul>
          </FoldRow>
        </Group>
      )}

      <RunMap v={v} />

      {v.order.length > 1 && (
        <div id="then"><Group title="Then" testId="route-order-group">
          <ol data-testid="route-order" className="divide-y divide-steel/70">
            {v.order.slice(1).map((s) => (
              <li key={s.id} id={`stop-${s.id}`}>
                <Row href={`/inbox/route/${day.id}/stop/${s.id}`} title={s.address.split(',').slice(0, 2).join(',')}
                  lead={<span className="grid size-8 place-items-center rounded-full font-bold text-white" style={{ background: COLOUR[s.slot] }}>{s.n}</span>}
                  sub={<>{SLOT_WORD[s.slot]} · {s.status === 'later' ? 'Later' : s.plan ? `about ${clockText(s.plan.eta)}` : ''}{s.plan?.late && <b className="text-alarm"> · late</b>}{s.chance && <b className="text-go"> · on your way</b>}</>} />
              </li>
            ))}
          </ol>
        </Group></div>
      )}

      <RunResults v={v} />
      <AppTabs eng={eng} active={listHome(eng, day.day, today, when).tab} />
    </main>
  );
}
