import Link from 'next/link';
import type { Contract, Engineer } from '@/db/schema';
import { dayLabel } from '@/domain/booking';
import { ADDRESS_REMOVED } from '@/domain/retention';
import { londonDate, systemClock } from '@/domain/time';
import { money } from '@/domain/contract-pay';
import { JOB_TYPES, SLOT_HOURS, clockText } from '@/domain/route-day';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { BusyButton } from '@/components/inbox/busy-button';
import { FoldRow, Group, Row, primaryBtn } from '@/components/ui/grouped';
import { nth } from '@/server/contracts';
import type { RunStop, RunView } from '@/server/route-day';
import type { Moved, Waiting } from '@/server/tally';
import { listHome } from '@/server/today';
import { copyRouteDayAction } from '../actions';
import { COLOUR, Mark, RunMap, RunResults, SLOT_WORD, Slot, directions, until } from './bits';
import { undoMoveAction } from './tally/actions';

const big = 'flex items-center justify-center rounded-[12px] font-semibold active:opacity-80';
const twoLines = (a: string) => a.split(',').slice(0, 2).join(',');

/** One line that says who's late and what to do about it, so the rows don't have to shout. */
function lateNote(v: RunView): { head: string; sub: string } | null {
  if (v.fromNine) return null;
  const ams = v.order.filter((s) => s.slot === 'am' && s.plan?.late).length;
  const pms = v.order.filter((s) => s.slot !== 'am' && s.plan?.late).length;
  const morning = v.now < SLOT_HOURS.am.to;
  const am = (n: number) => `${n} AM${n === 1 ? '' : 's'}`;
  if (morning && v.counts.amLeft > 0) {
    const head = `${am(v.counts.amLeft)} left · ${until(SLOT_HOURS.am.to - v.now)} to 1pm`;
    return { head, sub: ams ? `${ams} won’t make 1pm, so ring the office.` : 'On time so far.' };
  }
  if (!ams && !pms) return null;
  const head = [ams && `${am(ams)} running late`, pms && `${pms} won’t make 6pm`].filter(Boolean).join(' · ');
  return { head, sub: 'Ring the office, then carry on in this order.' };
}

/**
 * The run screen for one thumb (feature dayTally): the next stop with Directions, Done, No access and Later in the
 * same place every time, all above the tab bar. What was just marked, and the private callers, sit quietly underneath.
 */
export function QuickRun({ eng, v, when, past, contract, earned, tried, lastStop, callers, moved }: {
  eng: Engineer; v: RunView; when: string; past: boolean; contract: Contract | null; earned: number; tried: Map<string, string[]>; lastStop?: RunStop; callers: Waiting; moved: Moved | null;
}) {
  const { day, counts } = v;
  const tally = `/inbox/route/${day.id}/tally`;
  // Everything left has been moved to another day: this list is finished with.
  const home = listHome(eng, day.day, londonDate(systemClock.now()), when);
  const cleared = v.stops.some((s) => s.address === ADDRESS_REMOVED);
  const early = !!moved && moved.count === counts.left;
  const next = early ? null : v.next;
  const late = early ? null : lateNote(v);
  const before = next ? tried.get(next.id) : undefined;
  const finished = counts.done + counts.noAccess;
  const jobWord = (t: string) => JOB_TYPES.find(([k]) => k === t)?.[1] ?? '';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={`${when}${day.title ? ` · ${day.title}` : ''}`} back={home.back}
        sub={<span data-testid="route-counts">{counts.left} to go · {counts.done} done · {counts.noAccess} no access{contract && earned > 0 ? <> · <b data-testid="route-earned" className="font-cond text-[22px] text-go">{money(earned)}</b> earned</> : null}</span>} />

      {past && !early && !cleared && counts.left > 0 && (
        <form action={copyRouteDayAction.bind(null, day.id)} className="mx-4 mt-3 rounded-[12px] bg-white p-3" data-testid="route-again">
          <p className="text-dim">This list was for {dayLabel(day.day)}.</p>
          <BusyButton className="mt-2 min-h-12 w-full rounded-[12px] bg-van font-cond text-[20px] font-bold text-white">Start this list again today</BusyButton>
        </form>
      )}

      {late && (
        <p className="mx-4 mt-1 text-[15px] leading-snug text-dim" data-testid="late-note"><b className="block text-[17px] text-van">{late.head}</b>{late.sub}</p>
      )}

      {next ? (
        <section key={next.id} aria-labelledby="next" className="mx-4 mt-3 rounded-[12px] bg-white p-4" data-testid="next-stop" id={`stop-${next.id}`}>
          <p id="next" className="flex items-center gap-2 font-cond text-[15px] font-bold tracking-wide text-pipe-ink uppercase">
            Next{next.plan?.legMinutes != null && ` · ${next.plan.legMinutes} min drive`}<Slot s={next} />
            {next.plan && <span className="ml-auto font-app text-[15px] font-normal tracking-normal normal-case text-dim">about {clockText(next.plan.eta)}</span>}
          </p>
          {/* Two lines kept for the address, so the buttons stay put from one stop to the next. */}
          <Link href={`/inbox/route/${day.id}/stop/${next.id}`} className="mt-1 line-clamp-3 min-h-[75px] font-cond text-[30px] leading-tight font-bold text-van">{next.address}</Link>
          <p className="min-h-6 truncate text-dim">{[contract && jobWord(next.jobType), next.ref && `Job ${next.ref}`].filter(Boolean).join(' · ')}</p>
          {before && (
            <p className="mt-1 text-[15px] font-semibold text-ochre-ink" data-testid="tried-before">
              {nth(before.length + 1)} attempt – no access before on {before.map((d) => dayLabel(d)).join(', ')}
            </p>
          )}
          {next.plan?.early && <p className="mt-1 text-[15px] text-dim">A PM – you’re ahead, so knock and see if they’re in.</p>}
          {next.address !== ADDRESS_REMOVED && <a href={directions(next)} className={`${primaryBtn} mt-3 min-h-[56px]`}>Directions</a>}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Mark s={next} status="done" label="Done ✓" once className={`${big} min-h-[76px] bg-go text-[22px] text-white`} />
            <Mark s={next} status="no_access" label="No access" once className={`${big} min-h-[76px] bg-alarm-soft text-[22px] text-alarm`} />
          </div>
          <div className="mt-3 grid"><Mark s={next} status="later" label="Later" once className={`${big} min-h-[52px] bg-enamel text-[17px] text-van`} /></div>
        </section>
      ) : (
        <section className="mx-4 mt-3 rounded-[12px] bg-white p-5 text-center" data-testid="route-finished">
          <p className="font-cond text-[30px] font-bold">{early ? 'Finished for today ✓' : 'That’s the list done ✓'}</p>
          <p className="text-dim">{early && moved ? `${moved.count} moved to ${dayLabel(moved.day)}.` : 'Copy the results for the portal, then ring your own customers back.'}</p>
          <Link href={tally} className={`${primaryBtn} mt-4`} data-testid="see-your-day">See your day</Link>
          {early && <form action={undoMoveAction.bind(null, day.id, 'list')}><BusyButton className="mt-1 min-h-11 px-3 text-[17px] font-semibold text-cold-ink">Carry on with this list</BusyButton></form>}
        </section>
      )}

      {lastStop && (
        <div role="status" className="mx-4 mt-3 rounded-[12px] bg-white pr-2 pl-4" data-testid="just-marked">
          <div className="flex min-h-[52px] items-center gap-3">
            <span className="min-w-0 flex-1 truncate text-dim"><b className="text-van">{lastStop.status === 'done' ? 'Done ✓' : 'No access ✕'}</b> {lastStop.address.split(',')[0]}</span>
            <Mark s={lastStop} status="todo" label="Undo" once className="min-h-11 px-3 text-[17px] font-semibold text-cold-ink" />
          </div>
          {next && <span className="sr-only" data-testid="next-up">Next: {next.address.split(',')[0]}{next.plan?.legMinutes != null ? ` – ${next.plan.legMinutes} min` : ''}</span>}
          {lastStop.status === 'no_access' && <Link href={`/inbox/route/${day.id}/stop/${lastStop.id}?na=1`} className="flex min-h-11 items-center border-t border-hairline text-[17px] font-semibold text-cold-ink">Add a reason or photo</Link>}
        </div>
      )}

      {(callers.count > 0 || next) && <Group>
        {callers.count > 0 && (
          <Row testId="own-customers" href="/inbox" tone={callers.gas ? 'alarm' : 'normal'}
            title={callers.gas ? `Gas smell – ring now${callers.count > 1 ? ` · ${callers.count} waiting` : ''}` : <span className="font-normal">{callers.count} of your own customers waiting</span>} />
        )}
        {next && <Row testId="to-tally" href={tally} title={finished ? 'Your day so far' : 'Can’t do them all?'} sub={finished ? 'Finish early, or copy it for the portal' : 'Move the list to another day'} />}
      </Group>}

      {v.chance.length > 0 && !early && (
        <Group testId="chance-it">
          <FoldRow title="PMs on your way" sub="Knock if you’re passing" count={v.chance.length} tone="go">
            <ul className="divide-y divide-steel/70">
              {v.chance.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-4 py-2">
                  <Link href={`/inbox/route/${day.id}/stop/${s.id}`} className="min-w-0 flex-1"><b className="block truncate">{twoLines(s.address)}</b><span className="text-[15px] text-dim">{s.postcode}</span></Link>
                  <Mark s={s} status="done" label="Done" once className="min-h-11 rounded-[12px] bg-go px-4 text-[17px] font-semibold text-white" />
                </li>
              ))}
            </ul>
          </FoldRow>
        </Group>
      )}

      {v.order.length > 1 && !early && (
        <div id="then"><Group title="Then" testId="route-order-group">
          <ol data-testid="route-order" className="divide-y divide-steel/70">
            {v.order.slice(1).map((s) => (
              <li key={s.id} id={`stop-${s.id}`}>
                <Row href={`/inbox/route/${day.id}/stop/${s.id}`} title={twoLines(s.address)}
                  lead={<span className="grid size-8 place-items-center rounded-full font-bold text-white" style={{ background: COLOUR[s.slot] }}>{s.n}</span>}
                  sub={<>{SLOT_WORD[s.slot]} · {s.status === 'later' ? 'Later' : s.plan ? `about ${clockText(s.plan.eta)}` : ''}{s.plan?.late && ' · late'}{s.chance && <b className="text-go"> · on your way</b>}</>} />
              </li>
            ))}
          </ol>
        </Group></div>
      )}

      <RunMap v={v} />
      {v.fromNine && next && <p className="mx-4 mt-3 px-4 text-[13px] text-dim" data-testid="from-nine">Times are planned as if you start at 9am.</p>}
      <RunResults v={v} />
      <AppTabs eng={eng} active={home.tab} />
    </main>
  );
}
