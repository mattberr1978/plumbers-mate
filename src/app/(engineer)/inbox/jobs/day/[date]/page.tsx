import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { getProviders } from '@/providers';
import { isFeatureOn } from '@/server/features';
import { fillCandidates, roundDay } from '@/server/round-day';
import { roundsOf } from '@/server/rounds';
import { listRouteDays } from '@/server/route-day';
import { dayLabel } from '@/domain/booking';
import { londonDate } from '@/domain/time';
import { longDate } from '@/domain/gsr';
import { DEFAULT_TRAFFIC_FACTOR } from '@/domain/route';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { FoldRow, Group, plainBtn, primaryBtn, Row, secondaryBtn, StaticRow } from '@/components/ui/grouped';
import type { MapPin } from '@/components/inbox/round-map';
import { fillDayAction, tidyOrderAction } from './actions';
import { MapFold } from './map-fold';
import { oneDayOn, oneDayView } from '@/server/day-jobs';
import { DayJobRow } from '@/components/inbox/day-job';
import { money } from '@/domain/contract-pay';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Day' };

const mins = (m: number, about: boolean) => `${about ? 'about ' : ''}${m} min`;

/**
 * N4: the day page – the same for every day. Days build up on their own: once a day has jobs it says where they are
 * and offers customers due nearby to fill its gaps. Any day can take a job or a list of addresses. Map, the stops in order with the drive between them, Directions and Call for each.
 */
export default async function DayPage({ params, searchParams }: { params: Promise<{ date: string }>; searchParams: Promise<{ tidied?: string; offered?: string; removed?: string }> }) {
  const { date } = await params;
  const { tidied, offered, removed } = await searchParams;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) notFound();
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'bookIt') && !isFeatureOn(eng, 'serviceRounds')) notFound();
  const db = await getDb();
  const day = await roundDay(db, getProviders(db), eng, date, systemClock);
  const candidates = await fillCandidates(db, getProviders(db), eng, date, systemClock);
  const gaps = Math.max(0, roundsOf(eng).perDay - day.stops.length);
  const about = day.estimated;
  const traffic = (roundsOf(eng).trafficFactor ?? DEFAULT_TRAFFIC_FACTOR) !== 1;
  const n = day.stops.length;
  const where = day.title.split(' · ').slice(1).join(' · ');
  const lists = isFeatureOn(eng, 'routeDay') ? (await listRouteDays(db, eng, 60)).filter((l) => l.day === date) : [];
  // oneDay: own jobs and contract jobs as one list, each tagged Private or with the contractor's name.
  const one = oneDayOn(eng) ? await oneDayView(db, getProviders(db), eng, date, systemClock) : null;
  const today = londonDate(systemClock.now());
  const label = date === today ? 'Today' : dayLabel(date);
  const past = date < today;
  const done = one ? one.counts.done : day.stops.filter((s) => s.done).length;
  const total = one ? one.counts.total : n;
  // AP2: one line – "6 jobs · about 38 min driving · home by 4:30pm"; a past day says how many were done instead.
  const sub = total === 0 ? 'Nothing booked yet'
    : past ? `${total} ${total === 1 ? 'job' : 'jobs'}${done === total ? ' · all done ✓' : done ? ` · ${done} done ✓` : ''}`
    : one && one.contracts.length ? [`${total} jobs`, done && `${done} done`, one.counts.noAccess && `${one.counts.noAccess} no access`].filter(Boolean).join(' · ')
    : [`${n} ${n === 1 ? 'job' : 'jobs'}`, `${day.complete ? '' : 'at least '}${mins(day.totalMinutes, about)} driving`, day.homeBy && `home by ${day.homeBy}`].filter(Boolean).join(' · ');
  const pins: MapPin[] = [
    ...(day.base.point ? [{ point: day.base.point, label: '⌂', title: 'Home', color: '#c2410c' }] : []),
    ...(one
      ? one.jobs.flatMap((j, i) => (j.point ? [{ point: j.point, label: String(i + 1), title: `${i + 1} ${j.title}`, targetId: `stop-${i + 1}` }] : []))
      : day.stops.flatMap((s) => (s.point ? [{ point: s.point, label: String(s.n), title: `${s.n} ${s.name}`, targetId: `stop-${s.n}` }] : []))),
  ];

  const status = (text: string, testId?: string) => <p role="status" className="mx-4 mt-3 text-[15px] font-semibold text-go" data-testid={testId}>{text}</p>;
  const smallBtn = 'flex min-h-11 shrink-0 items-center justify-center rounded-[12px] bg-enamel px-3 text-[15px] font-semibold text-van active:opacity-80';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={label} sub={<span data-testid="round-total">{sub}</span>} back={{ href: '/inbox/jobs', label: 'Diary' }} />
      {removed && status('Removed from the diary ✓')}
      {tidied !== undefined && status(Number(tidied) > 0 ? `Tidied ✓ – ${tidied} min less driving` : 'Already in a good order ✓')}
      {offered !== undefined && status(Number(offered) > 0 ? `Offered ✓ – ${offered} ${Number(offered) === 1 ? 'visit' : 'visits'} pencilled in. They’ll get a text; YES books it.` : 'Nothing offered – that day may be full now.', 'fill-done')}
      {where && <p className="px-8 pt-6 text-[13px] font-semibold tracking-[0.04em] text-dim uppercase" data-testid="day-kind">{where}</p>}
      <div className="mx-4 mt-1.5 overflow-hidden rounded-[12px] bg-white first:mt-4">
        <ol className="divide-y divide-steel/70" data-testid="round-stops">
          {one && one.jobs.map((j, i) => <DayJobRow key={j.key} j={j} n={i + 1} directions={!past} leg={past || j.done || j.noAccess ? undefined : j.point === null ? 'no map point' : j.driveMinutes === null ? '' : `${mins(j.driveMinutes, about)} drive`} />)}
          {!one && day.stops.map((s) => (
            <li key={s.bookingId} id={`stop-${s.n}`} data-testid="round-stop" className="flex items-center pr-4">
              <Link href={s.href} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 active:bg-enamel">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] leading-snug font-semibold text-van">{s.name}</span>
                  <span className="block truncate text-[15px] leading-snug text-dim">
                    {[s.many, s.time, s.address.split(',')[0] || s.postcode].filter(Boolean).join(' · ')}
                    {!past && <> · <span data-testid="round-leg">{s.point === null ? 'no map point' : s.legMinutes === null ? '' : `${mins(s.legMinutes, about)} drive`}</span></>}
                  </span>
                </span>
                {s.done ? <span className="shrink-0 text-[15px] font-semibold text-go" data-testid="stop-done">Done ✓</span> : <span aria-hidden className="shrink-0 pr-2 text-[20px] leading-none text-steel">›</span>}
              </Link>
              {!past && !s.done && <a href={s.directionsUrl} target="_blank" rel="noreferrer" className={smallBtn} data-testid="stop-directions">Directions</a>}
            </li>
          ))}
        </ol>
        {total === 0 && <StaticRow title={`Nothing booked on ${label === 'Today' ? 'today' : label} yet`} sub="Free to book" />}
        {pins.length > 1 && (
          <div className="border-t border-steel/70">
            <MapFold pins={pins} line={day.line} note={day.line && !day.line.road ? 'Straight line – no road data' : undefined} />
          </div>
        )}
      </div>
      <p className="px-8 pt-1.5 text-[13px] leading-snug text-dim" data-testid="times-source">
        From home ({day.base.postcode}). {about ? 'Times are estimates – straight line, no road data.' : `Road times from OpenRouteService${traffic ? ', with London traffic added' : ''}.`} Map © OpenStreetMap contributors, OpenFreeMap.
      </p>
      {!past && ((gaps > 0 && candidates.length > 0) || day.tidySaves !== null) && (
        <Group>
          {gaps > 0 && candidates.length > 0 && (
            <FoldRow testId="fill-day" title={`${gaps} ${gaps === 1 ? 'gap' : 'gaps'} to fill`} sub={`${candidates.length} ${candidates.length === 1 ? 'customer' : 'customers'} near this day ${candidates.length === 1 ? 'is' : 'are'} due`}>
              <form action={fillDayAction.bind(null, date)} className="space-y-2 px-4 pt-2 pb-4">
                <ul className="space-y-1">
                  {candidates.map((c, i) => (
                    <li key={c.documentId}>
                      <label className="flex min-h-12 items-start gap-3 py-1">
                        <input type="checkbox" name="doc" value={c.documentId} defaultChecked={i < gaps} className="mt-1 h-6 w-6 shrink-0 accent-van" />
                        <span className="min-w-0">
                          <span className="block font-semibold">{c.name}</span>
                          <span className="block truncate text-[15px] text-dim">{c.address}</span>
                          <span className="block text-[15px] text-dim">Due {longDate(c.dueDate)}{c.minutesFromNearestStop !== null ? ` · about ${c.minutesFromNearestStop} min from a stop` : ''}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <button className={secondaryBtn} data-testid="fill-send">Offer the ticked ones this day</button>
                <p className="text-[13px] text-dim">Each gets the usual offer text now (a landlord gets one text). At most {gaps} – the day’s gaps.</p>
              </form>
            </FoldRow>
          )}
          {day.tidySaves !== null && (
            <form action={tidyOrderAction.bind(null, date)}>
              <button className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left active:bg-enamel" data-testid="tidy-order">
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold text-cold-ink">Tidy the order – saves {day.tidySaves} min</span>
                  <span className="block text-[15px] text-dim">Only moves visits not offered yet. Booked ones keep their times.</span>
                </span>
              </button>
            </form>
          )}
        </Group>
      )}
      {one && one.contracts.length > 0 && (
        <Group title="For the contractor" footer="Your day’s results, ready to copy into their portal.">
          {one.contracts.map((c) => <Row key={c.id} href={`/inbox/route/${c.id}${isFeatureOn(eng, 'dayTally') ? '/tally' : ''}`} testId="day-contract" title={c.name} sub={`${c.done} of ${c.total} done${c.noAccess ? ` · ${c.noAccess} no access` : ''}`} value={c.earnedPence ? money(c.earnedPence) : undefined} />)}
        </Group>
      )}
      {!one && lists.length > 0 && (
        <Group title="Lists of addresses">
          {lists.map((l) => <Row key={l.id} href={`/inbox/route/${l.id}`} testId="day-list" title={l.title || 'List'} sub={`${l.stops} addresses · ${l.left ? `${l.left} to go` : 'all finished ✓'}`} />)}
        </Group>
      )}
      <div className="space-y-2 px-4 pt-6" data-testid="day-add">
        <Link href={`/inbox/jobs/day/${date}/add`} className={primaryBtn}>+ Add a job</Link>
        {isFeatureOn(eng, 'routeDay') && <Link href={`/inbox/route?day=${date}`} className={plainBtn} data-testid="paste-list">{one ? 'Paste jobs from a contractor’s list' : '+ Add a list of addresses'}</Link>}
      </div>
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
