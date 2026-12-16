import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { dayLabel } from '@/domain/booking';
import { longDate } from '@/domain/gsr';
import { callLink, directionsLink } from '@/domain/phone-apps';
import { londonDate, systemClock } from '@/domain/time';
import { getVisit, type VisitState } from '@/server/visits';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { movePencilledAction, removePencilledAction } from '../../jobs/actions';
import { startVisitRecordAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Visit' };

const big = 'flex min-h-14 w-full items-center justify-center rounded-[12px] font-cond text-[20px] font-bold';
const STATE: Record<VisitState, { text: string; tone: string }> = {
  pencilled: { text: 'Pencilled in – the customer is offered the day by text before it', tone: 'bg-ochre-soft text-ochre-ink' },
  offered: { text: 'Offered by text – waiting for YES', tone: 'bg-cold-soft text-cold-ink' },
  choosing: { text: 'Asked for another day – picking 1 or 2', tone: 'bg-cold-soft text-cold-ink' },
  unanswered: { text: 'No reply to the text – give them a ring', tone: 'bg-alarm-soft text-alarm' },
  booked: { text: 'Booked – the customer said YES', tone: 'bg-[#e6f3ec] text-go' },
};

/** N4: one service or gas safety visit. Back goes to its day; the next step is starting this year's record. */
export default async function VisitPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ moved?: string; error?: string }> }) {
  const { id } = await params;
  const { moved, error } = await searchParams;
  const eng = await requireEngineer();
  const v = await getVisit(await getDb(), eng, id);
  if (!v) notFound();
  const day = v.booking.bookedDate;
  const today = londonDate(systemClock.now());
  const tel = v.record.customerPhone ? callLink(v.record.customerPhone) : null;
  const canMove = v.booking.status === 'pencilled';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={v.record.customerName} sub={`${v.kind} · ${day === today ? 'Today' : dayLabel(day)}, ${v.when}`} back={{ href: `/inbox/jobs/day/${day}`, label: day === today ? 'Today' : dayLabel(day) }} />
      <div className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}
        {moved && <p role="status" className="rounded-[12px] bg-white p-3 font-bold text-van">Moved ✓ – now {dayLabel(day)}</p>}
        <p className={`rounded-[12px] p-3 font-semibold ${STATE[v.state].tone}`} data-testid="visit-state">{STATE[v.state].text}</p>
        <p className="rounded-[12px] bg-white p-4 text-[18px]">{v.address}</p>
        <div className="grid grid-cols-2 gap-2">
          <a href={directionsLink(v.address)} className={`${big} bg-van text-white`}>Directions</a>
          {tel ? <a href={tel} className={`${big} border-2 border-van bg-white text-van`}>Call</a> : <span />}
        </div>

        <form action={startVisitRecordAction.bind(null, v.booking.id)}>
          <button className={`${big} bg-go text-white`} data-testid="start-record">Start this year’s {v.kind === 'Gas safety check' ? 'gas safety record' : 'service record'}</button>
        </form>
        <p className="text-center text-[15px] text-dim">Same customer, address and boiler as last time – you fill in today’s checks.</p>

        <Link href={`/inbox/documents/${v.record.id}`} className="flex min-h-[56px] items-center justify-between rounded-[12px] bg-white px-4" data-testid="last-record">
          <span><b className="block">Last time</b><span className="text-dim">{v.content?.checkDate ? longDate(v.content.checkDate) : 'Record'}{v.content?.appliances?.[0]?.make ? ` · ${v.content.appliances[0].make} ${v.content.appliances[0].model}`.trimEnd() : ''}</span></span>
          <span aria-hidden className="text-dim">›</span>
        </Link>

        {canMove && (
          <details className="rounded-[12px] bg-white" data-testid="visit-move">
            <summary className="flex min-h-[56px] cursor-pointer items-center px-4 font-bold">Move or remove this visit</summary>
            <div className="space-y-3 px-4 pb-4">
              <form action={movePencilledAction.bind(null, v.booking.id)} className="flex items-end gap-2">
                <input type="hidden" name="back" value="visit" />
                <label className="flex-1 font-semibold">New day
                  <input type="date" name="date" required defaultValue={day} min={today} max={v.dueBy ?? undefined} className="mt-1 block min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-2" />
                </label>
                <button className="min-h-12 rounded-[12px] bg-van px-4 font-cond text-lg font-bold text-white">Move</button>
              </form>
              {v.dueBy && <p className="text-[15px] text-dim">Must be done by {longDate(v.dueBy)}.</p>}
              <form action={removePencilledAction.bind(null, v.booking.id)}>
                <input type="hidden" name="day" value={day} />
                <button className="min-h-12 font-semibold text-alarm underline">Remove from the diary</button>
              </form>
            </div>
          </details>
        )}
      </div>
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
