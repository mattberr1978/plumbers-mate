import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { dayLabel } from '@/domain/booking';
import { directionsLink } from '@/domain/phone-apps';
import { JOB_TYPES, SLOT_HOURS, clockText } from '@/domain/route-day';
import { money } from '@/domain/contract-pay';
import { earlierNoAccess, getContract, nth } from '@/server/contracts';
import { londonDate, systemClock } from '@/domain/time';
import { NO_ACCESS_REASONS, runView, type RunStop } from '@/server/route-day';
import { requireEngineer } from '@/server/session';
import { RoundMapLazy } from '@/components/inbox/round-map-lazy';
import type { MapPin } from '@/components/inbox/round-map';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { MapFold } from '@/components/inbox/map-fold';
import { copyRouteDayAction, markStopAction } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Route day' };

const COLOUR = { am: '#2b63c6', pm: '#1f7a4a', any: '#1f2d36', done: '#9aa5ab', no_access: '#c62f25', here: '#c2410c' };
const SLOT_BADGE = { am: 'bg-cold-soft text-cold-ink', pm: 'bg-[#e6f3ec] text-go', any: 'bg-enamel text-dim' } as const;
const SLOT_WORD = { am: 'AM', pm: 'PM', any: 'Any' } as const;
const big = 'flex min-h-14 items-center justify-center rounded-[12px] font-cond text-[20px] font-bold';

function Slot({ s }: { s: RunStop }) {
  return <span className={`rounded px-1.5 py-0.5 text-[13px] font-bold ${SLOT_BADGE[s.slot]}`}>{SLOT_WORD[s.slot]}</span>;
}

function Mark({ s, status, label, className }: { s: RunStop; status: 'done' | 'later' | 'todo'; label: string; className: string }) {
  return (
    <form action={markStopAction.bind(null, s.id)} className="contents">
      <input type="hidden" name="status" value={status} />
      <button className={className}>{label}</button>
    </form>
  );
}

const until = (mins: number) => (mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m` : ''}`.trim() : `${mins} min`);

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
  const today = londonDate(systemClock.now());
  const when = day.day === today ? 'Today' : dayLabel(day.day);
  const lastStop = last ? v.stops.find((s) => s.id === last && (s.status === 'done' || s.status === 'no_access')) : undefined;
  const lateAms = v.order.filter((s) => s.slot === 'am' && s.plan?.late).length;
  const toOne = SLOT_HOURS.am.to - v.now;

  const chanceRow = (s: RunStop) => (
    <li key={s.id} className="flex items-center gap-2 rounded-[10px] bg-white p-2">
      <Link href={`/inbox/route/${day.id}/stop/${s.id}`} className="min-w-0 flex-1"><b className="block truncate">{s.address.split(',').slice(0, 2).join(',')}</b><span className="text-[14px] text-dim">{s.postcode}</span></Link>
      <Mark s={s} status="done" label="Done" className="min-h-11 rounded-[10px] bg-go px-3 font-bold text-white" />
    </li>
  );

  const pins: MapPin[] = [
    ...(v.here ? [{ point: v.here, label: '●', color: COLOUR.here, title: 'You are here' }] : []),
    ...v.done.filter((s) => s.point).map((s) => ({ point: s.point!, label: s.status === 'done' ? '✓' : '✕', color: COLOUR[s.status as 'done' | 'no_access'], title: `${s.address} – ${s.status === 'done' ? 'done' : 'no access'}` })),
    ...v.order.filter((s) => s.point).map((s) => ({ point: s.point!, label: String(s.n), color: s.id === next?.id ? '#e0a526' : COLOUR[s.slot], title: `${s.n}. ${s.address} (${SLOT_WORD[s.slot]})`, targetId: `stop-${s.id}` })),
  ];

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={`${when}${day.title ? ` · ${day.title}` : ''}`} back={{ href: `/inbox/jobs/day/${day.day}`, label: when }}
        sub={<span data-testid="route-counts">{counts.left} to go · {counts.done} done · {counts.noAccess} no access{contract ? <> · <b data-testid="route-earned">{money(earned)}</b></> : null}</span>} />

      {day.day < today && (
        <form action={copyRouteDayAction.bind(null, day.id)} className="mx-[18px] mt-3 rounded-[12px] bg-white p-3" data-testid="route-again">
          <p className="text-dim">This list was for {dayLabel(day.day)}.</p>
          <button className="mt-2 min-h-12 w-full rounded-[12px] bg-van font-cond text-[20px] font-bold text-white">Start this list again today</button>
        </form>
      )}

      {lastStop && (
        <div role="status" className="mx-[18px] mt-3 flex items-center justify-between gap-3 rounded-[12px] bg-white p-3">
          <span><b>{lastStop.status === 'done' ? 'Done ✓' : 'No access ✕'}</b> <span className="text-dim">{lastStop.address.split(',')[0]}</span></span>
          <Mark s={lastStop} status="todo" label="Undo" className="min-h-11 rounded-[10px] border-2 border-steel px-3 font-bold" />
        </div>
      )}

      {v.fromNine && next && <p className="mx-[18px] mt-3 text-[15px] text-dim" data-testid="from-nine">Times are planned as if you start at 9am.</p>}
      {!v.fromNine && v.now < SLOT_HOURS.am.to && counts.amLeft > 0 && (
        <p className={`mx-[18px] mt-3 rounded-[12px] p-3 font-semibold ${lateAms ? 'bg-alarm-soft text-alarm' : 'bg-cold-soft text-cold-ink'}`} data-testid="am-clock">
          {counts.amLeft} AM{counts.amLeft === 1 ? '' : 's'} left · {until(toOne)} to 1pm
          {lateAms > 0 && <span className="block font-normal">{lateAms} won’t make 1pm at this rate – worth a ring to say you’ll be late.</span>}
        </p>
      )}

      {next ? (
        <section aria-labelledby="next" className="mx-[18px] mt-3 rounded-[16px] border-4 border-pipe bg-white p-4" data-testid="next-stop" id={`stop-${next.id}`}>
          <p id="next" className="flex items-center gap-2 font-cond text-[15px] font-bold tracking-wide text-pipe-ink uppercase">
            Next{next.plan?.legMinutes != null && ` · ${next.plan.legMinutes} min drive`}<Slot s={next} />
            {next.plan && <span className="ml-auto font-app text-[14px] font-normal tracking-normal normal-case text-dim">about {clockText(next.plan.eta)}</span>}
          </p>
          <Link href={`/inbox/route/${day.id}/stop/${next.id}`} className="mt-1 block font-cond text-[28px] leading-tight font-bold text-van">{next.address}</Link>
          {(next.ref || contract) && <p className="text-dim">{[contract && jobWord(next.jobType), next.ref && `Job ${next.ref}`].filter(Boolean).join(' · ')}</p>}
          {tried.get(next.id) && (
            <p className="mt-1 rounded-[10px] bg-ochre-soft px-2.5 py-1.5 text-[15px] font-semibold text-ochre-ink" data-testid="tried-before">
              {nth(tried.get(next.id)!.length + 1)} attempt – no access before on {tried.get(next.id)!.map((d) => dayLabel(d)).join(', ')}
            </p>
          )}
          {next.plan?.early && <p className="mt-1 text-[15px] text-dim">A PM – you’re ahead, so knock and see if they’re in.</p>}
          {next.plan?.late && <p className="mt-1 font-semibold text-alarm">Running late for its {SLOT_WORD[next.slot]} slot.</p>}
          <a href={directionsLink(next.address)} className={`${big} mt-3 w-full bg-van text-white`}>Directions</a>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <Mark s={next} status="done" label="Done ✓" className={`${big} bg-go text-white`} />
            <Link href={`/inbox/route/${day.id}/stop/${next.id}?na=1`} className={`${big} bg-alarm-soft text-alarm`}>No access</Link>
            <Mark s={next} status="later" label="Later" className={`${big} border-2 border-steel bg-white text-van`} />
          </div>
        </section>
      ) : (
        <section className="mx-[18px] mt-3 rounded-[16px] bg-white p-5 text-center" data-testid="route-finished">
          <p className="font-cond text-[28px] font-bold">All done ✓</p>
          <p className="text-dim">{counts.done} done · {counts.noAccess} no access{contract ? ` · ${money(earned)} for ${contract.name}` : ''}. Download the results below to send back.</p>
        </section>
      )}

      {v.chance.length > 0 && (
        <section aria-labelledby="chance" className="mx-[18px] mt-3 rounded-[12px] bg-[#e6f3ec] p-3" data-testid="chance-it">
          <h2 id="chance" className="font-cond text-[19px] font-bold text-go">PMs on your way – knock if you’re passing</h2>
          {/* The nearest one only, so the next stop and Then stay on one screen; the rest are a tap away. */}
          <ul className="mt-1 space-y-2">{v.chance.slice(0, 1).map(chanceRow)}</ul>
          {v.chance.length > 1 && (
            <details className="mt-2">
              <summary className="flex min-h-11 cursor-pointer items-center font-bold text-go">+ {v.chance.length - 1} more</summary>
              <ul className="space-y-2">{v.chance.slice(1).map(chanceRow)}</ul>
            </details>
          )}
        </section>
      )}

      {pins.length > 1 && (
        <MapFold>
          <RoundMapLazy pins={pins} line={v.line} height="40dvh" testId="route-map" />
          <p className="px-[18px] py-2 text-[13px] text-dim">
            <span style={{ color: COLOUR.am }}>●</span> AM 9–1 · <span style={{ color: COLOUR.pm }}>●</span> PM 1–6 · <span style={{ color: '#c8952a' }}>●</span> next · ✓ done · <span style={{ color: COLOUR.no_access }}>✕</span> no access. {v.estimated ? 'Drive times are estimates – straight line, no road data.' : 'Road times from OpenRouteService, with London traffic added.'}
          </p>
        </MapFold>
      )}

      {v.order.length > 1 && (
        <section aria-labelledby="then" className="pt-4">
          <h2 id="then" className="px-[18px] pb-2 font-cond text-[22px] font-semibold">Then</h2>
          <ol className="border-y border-steel bg-white" data-testid="route-order">
            {v.order.slice(1).map((s) => (
              <li key={s.id} id={`stop-${s.id}`} className="border-b border-steel last:border-0">
                <Link href={`/inbox/route/${day.id}/stop/${s.id}`} className="flex min-h-[52px] items-center gap-3 px-[18px] py-1.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full font-bold text-white" style={{ background: COLOUR[s.slot] }}>{s.n}</span>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate">{s.address.split(',').slice(0, 2).join(',')}</b>
                    <span className="flex items-center gap-2 text-[14px] text-dim"><Slot s={s} />{s.status === 'later' ? 'Later' : s.plan ? `about ${clockText(s.plan.eta)}` : ''}{s.plan?.late && <b className="text-alarm">late</b>}{s.chance && <b className="text-go">on your way</b>}</span>
                  </span>
                  <span className="text-dim">›</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      <details className="group mt-4 border-y border-steel bg-white" data-testid="route-results">
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-[18px] py-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1"><b className="block text-[17px]">Results</b><span className="block truncate text-[14.5px] text-dim">{v.done.length} finished · download to send back</span></span>
          <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
        </summary>
        <div className="border-t border-steel">
          {v.done.length > 0 && (
            <ul data-testid="route-done">
              {v.done.map((s) => (
                <li key={s.id} className="border-b border-steel">
                  <Link href={`/inbox/route/${day.id}/stop/${s.id}`} className="flex min-h-[52px] items-center gap-3 px-[18px] py-2">
                    <span aria-hidden className={s.status === 'done' ? 'text-go' : 'text-alarm'}>{s.status === 'done' ? '✓' : '✕'}</span>
                    <span className="min-w-0 flex-1 truncate">{s.address.split(',')[0]}</span>
                    <span className="text-[14px] text-dim">{s.status === 'no_access' ? NO_ACCESS_REASONS.find(([k]) => k === s.reason)?.[1] : 'Done'}{s.photoKeys.length ? ` · ${s.photoKeys.length} 📷` : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="p-[18px]">
            <a href={`/inbox/route/${day.id}/export`} className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel bg-white font-bold" data-testid="route-export">Download results (CSV)</a>
          </div>
        </div>
      </details>
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
