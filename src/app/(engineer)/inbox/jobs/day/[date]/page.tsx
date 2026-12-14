import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { getProviders } from '@/providers';
import { isFeatureOn } from '@/server/features';
import { fillCandidates, roundDay } from '@/server/round-day';
import { roundsOf } from '@/server/rounds';
import { longDate } from '@/domain/gsr';
import { DEFAULT_TRAFFIC_FACTOR } from '@/domain/route';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { RoundMapLazy } from '@/components/inbox/round-map-lazy';
import type { MapPin } from '@/components/inbox/round-map';
import { fillDayAction, tidyOrderAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Round day' };

const mins = (m: number, about: boolean) => `${about ? 'about ' : ''}${m} min`;

/** SR3: one day's round – map, the stops in order with the drive between them, and Directions for each. */
export default async function RoundDayPage({ params, searchParams }: { params: Promise<{ date: string }>; searchParams: Promise<{ tidied?: string; offered?: string }> }) {
  const { date } = await params;
  const { tidied, offered } = await searchParams;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) notFound();
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'serviceRounds')) notFound();
  const db = await getDb();
  const day = await roundDay(db, getProviders(db), eng, date, systemClock);
  const candidates = await fillCandidates(db, getProviders(db), eng, date, systemClock);
  const gaps = Math.max(0, roundsOf(eng).perDay - day.stops.length);
  const about = day.estimated;
  const traffic = (roundsOf(eng).trafficFactor ?? DEFAULT_TRAFFIC_FACTOR) !== 1;
  const n = day.stops.length;
  const sub = n === 0 ? 'Nothing booked yet' : `${n} ${n === 1 ? 'visit' : 'visits'} · ${day.complete ? '' : 'at least '}${mins(day.totalMinutes, about)} driving`;
  const pins: MapPin[] = [
    ...(day.base.point ? [{ point: day.base.point, label: '⌂', title: 'Home', color: '#c2410c' }] : []),
    ...day.stops.flatMap((s) => (s.point ? [{ point: s.point, label: String(s.n), title: `${s.n} ${s.name}`, targetId: `stop-${s.n}` }] : [])),
  ];

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={day.title} sub={<span data-testid="round-total">{sub}</span>} back={{ href: '/inbox/jobs', label: 'Jobs' }} />
      {pins.length > 1 && <RoundMapLazy pins={pins} line={day.line} />}
      {pins.length > 1 && day.line && !day.line.road && (
        <p className="px-[18px] pt-1 text-sm text-dim" data-testid="straight-line">Straight line – no road data</p>
      )}
      {tidied !== undefined && (
        <p role="status" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-van">
          {Number(tidied) > 0 ? `Tidied ✓ – ${tidied} min less driving` : 'Already in a good order'}
        </p>
      )}
      {offered !== undefined && (
        <p role="status" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-van" data-testid="fill-done">
          {Number(offered) > 0 ? `Offered ✓ – ${offered} ${Number(offered) === 1 ? 'visit' : 'visits'} pencilled in. They’ll get a text; YES books it.` : 'Nothing offered – that day may be full now.'}
        </p>
      )}
      {gaps > 0 && candidates.length > 0 && (
        <details className="mx-[18px] mt-3 rounded-[12px] border-2 border-van bg-white" data-testid="fill-day">
          <summary className="flex min-h-14 cursor-pointer items-center justify-between px-4 font-cond text-xl font-bold">
            {gaps} {gaps === 1 ? 'gap' : 'gaps'} – {candidates.length} {candidates.length === 1 ? 'customer' : 'customers'} nearby {candidates.length === 1 ? 'is' : 'are'} due <span aria-hidden className="text-dim">›</span>
          </summary>
          <form action={fillDayAction.bind(null, date)} className="space-y-2 px-4 pb-4">
            <ul className="space-y-1">
              {candidates.map((c, i) => (
                <li key={c.documentId}>
                  <label className="flex min-h-12 items-start gap-3 py-1">
                    <input type="checkbox" name="doc" value={c.documentId} defaultChecked={i < gaps} className="mt-1 h-6 w-6 shrink-0 accent-van" />
                    <span className="min-w-0">
                      <span className="block font-bold">{c.name}</span>
                      <span className="block truncate text-sm text-van-2">{c.address}</span>
                      <span className="block text-sm text-dim">Due {longDate(c.dueDate)}{c.minutesFromNearestStop !== null ? ` · about ${c.minutesFromNearestStop} min from a stop` : ''}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <button className="min-h-14 w-full rounded-[12px] bg-van font-cond text-xl font-bold text-white" data-testid="fill-send">Offer the ticked ones this day</button>
            <p className="text-sm text-dim">Each gets the usual offer text now (a landlord gets one text). At most {gaps} – the day’s gaps.</p>
          </form>
        </details>
      )}
      {day.tidySaves !== null && (
        <form action={tidyOrderAction.bind(null, date)} className="mx-[18px] mt-3">
          <button className="min-h-14 w-full rounded-[12px] bg-van font-cond text-xl font-bold text-white" data-testid="tidy-order">Tidy the order – saves {day.tidySaves} min</button>
          <p className="mt-1 text-sm text-dim">Only moves visits not offered to the customer yet. Booked ones keep their times.</p>
        </form>
      )}
      <ol className="mt-3 bg-white" data-testid="round-stops">
        <li className="flex min-h-12 items-center gap-3 border-b border-steel px-[18px] py-2 text-van-2">
          <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-white">⌂</span>
          <span className="font-bold">Home</span><span className="text-dim">· {day.base.postcode}</span>
        </li>
        {day.stops.map((s) => (
          <li key={s.bookingId} id={`stop-${s.n}`} className="border-b border-steel" data-testid="round-stop">
            <p className="px-[18px] pt-2 text-sm font-semibold text-dim" data-testid="round-leg">
              {s.point === null ? 'No map point for this one' : s.legMinutes === null ? '' : `↓ ${mins(s.legMinutes, about)} drive`}
            </p>
            <div className="flex items-start gap-3 px-[18px] py-2">
              <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-van font-bold text-white">{s.n}</span>
              <Link href={s.href} className="min-w-0 flex-1">
                <span className="block truncate font-cond text-[23px] leading-[1.05] font-bold">{s.name}</span>
                <span className="block text-base text-van-2">{[s.time, s.postcode].filter(Boolean).join(' · ')}</span>
                <span className="block truncate text-sm text-dim">{s.address}</span>
              </Link>
            </div>
            <div className="flex gap-2 px-[18px] pb-3">
              <a href={s.directionsUrl} target="_blank" rel="noreferrer" className="flex min-h-12 flex-1 items-center justify-center rounded-[12px] border-2 border-van bg-white font-cond text-lg font-bold text-van" data-testid="stop-directions">Directions</a>
              {s.callUrl && <a href={s.callUrl} className="flex min-h-12 flex-1 items-center justify-center rounded-[12px] bg-van font-cond text-lg font-bold text-white">Call</a>}
            </div>
          </li>
        ))}
      </ol>
      {n === 0 && <p className="px-[18px] py-6 text-center text-lg text-dim">Nothing booked or pencilled in on this day.</p>}
      <p className="px-[18px] pt-4 text-sm text-dim" data-testid="times-source">
        {about ? 'Times are estimates – straight line, no road data.' : `Road times from OpenRouteService${traffic ? ', with London traffic added' : ''}.`} Map © OpenStreetMap contributors, OpenFreeMap.
      </p>
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
