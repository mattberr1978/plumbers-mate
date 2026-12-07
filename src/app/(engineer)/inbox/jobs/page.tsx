import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { startFaultFindAction } from '../fault-finder/actions';
import { listDueSoon, remindersOn } from '@/server/reminders';
import { dueLabel } from '@/domain/reminders';
import { longDate } from '@/domain/gsr';
import { bookInDueAction } from '../actions';
import { listInbox } from '@/server/inbox';
import { listJobs, planToday } from '@/server/jobs';
import { getProviders } from '@/providers';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { TravelMinutes } from '@/components/inbox/bits';
import { travelBand } from '@/domain/travel';
import { londonDate } from '@/domain/time';
import { onMyWayAction, movePencilledAction, removePencilledAction } from './actions';
import { JOB_CHIPS, parseRange } from '@/domain/date-range';
import { DateFilter } from '@/components/inbox/date-filter';
import { directionsLink } from '@/domain/phone-apps';
import { NewJobButton } from '@/components/inbox/new-job-button';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Jobs' };

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ error?: string; moved?: string; range?: string; from?: string; to?: string }> }) {
  const { error, moved } = await searchParams;
  const eng = await requireEngineer();
  const booking = isFeatureOn(eng, 'bookIt');
  const phoneAppsOn = isFeatureOn(eng, 'phoneApps');
  const faultFinderOn = isFeatureOn(eng, 'faultFinder');
  if (!booking && !remindersOn(eng)) redirect('/inbox');
  const db = await getDb();
  const sp = await searchParams;
  const range = parseRange(sp, systemClock.now());
  const days = await listJobs(db, eng, systemClock, { range });
  const waiting = (await listInbox(db, eng.id, systemClock)).length;
  const dueSoon = await listDueSoon(db, eng, systemClock);
  const pencilled = await listJobs(db, eng, systemClock, { pencilled: true });
  const today = londonDate(systemClock.now());
  const plan = range ? null : await planToday(db, getProviders(db), eng, systemClock);

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Jobs" sub={booking ? (range ? 'Jobs on the days you picked' : "Everything booked, soonest first") : "Coming up"} right={<NewJobButton />} />
      {error && <p role="alert" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
      {moved && <p role="status" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-van">Moved ✓</p>}
      {booking && <DateFilter path="/inbox/jobs" chips={JOB_CHIPS} state={sp} jump resultCount={days.length} active={Boolean(range)} />}
      {plan && (
        <section aria-labelledby="day-plan" data-testid="day-plan" className="mx-[18px] mt-3 rounded-[12px] border-2 border-van bg-white p-4">
          <h2 id="day-plan" className="font-cond text-[22px] leading-tight font-bold">Today’s best order</h2>
          <p className="mt-0.5 text-base text-van-2" data-testid="day-plan-total">
            About {plan.totalMinutes} min driving{plan.complete ? '' : ' or more'}{plan.changed ? '' : ' – you’re already in a good order'}
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-6 text-lg">
            {plan.suggested.map((j) => (
              <li key={j.bookingId}><Link href={j.href} className="font-bold text-van underline">{j.name}</Link> <span className="text-dim">· {j.when}{j.area ? ` · ${j.area}` : ''}</span></li>
            ))}
          </ol>
        </section>
      )}
      {booking && (days.length === 0 ? (
        range ? null : (
        <p className="px-8 py-12 text-center text-lg text-dim" data-testid="jobs-empty">
          {waiting > 0
            ? <>Nothing booked today – <Link href="/inbox" className="font-bold text-van underline">{waiting} {waiting === 1 ? 'enquiry' : 'enquiries'} waiting</Link></>
            : <>Nothing booked today – <Link href="/inbox" className="font-bold text-van underline">check your inbox</Link></>}
        </p>
        )
      ) : (
        <div data-testid="jobs-list">
          {days.map((d, i) => (
            <section key={d.date} aria-labelledby={`day-${d.date}`}>
              {d.later && !days[i - 1]?.later && <p className="mt-3 border-t-2 border-steel px-[18px] pt-3 text-[15px] font-bold text-dim">After this week</p>}
              <h2 id={`day-${d.date}`} className="px-[18px] pt-4 pb-1.5 font-cond text-[22px] font-semibold text-dim">{d.label}</h2>
              <ul className="bg-white">
                {d.jobs.map((j) => (
                  <li key={j.bookingId} className="border-b border-steel">
                    <Link href={j.href} className="flex min-h-[76px] items-center gap-4 px-[18px] py-3 active:bg-enamel">
                      <span className="w-[5.5rem] shrink-0 font-cond text-[22px] leading-none font-bold">{j.when}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-cond text-[23px] leading-[1.05] font-bold">{j.name}</span>
                        <span className="mt-0.5 block truncate text-base text-van-2">{j.jobLabel}</span>
                        {j.area && <span className="block truncate text-sm text-dim">{j.area}</span>}
                      </span>
                      {j.travelMinutes !== null && <TravelMinutes band={travelBand(j.travelMinutes, eng.settings)} minutes={j.travelMinutes} />}
                    </Link>
                    {phoneAppsOn && j.area && (
                      <div className="px-[18px] pb-3">
                        <a href={directionsLink(j.area)} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-van bg-white font-cond text-lg font-bold text-van" data-testid="job-directions">Directions</a>
                      </div>
                    )}
                    {faultFinderOn && j.enquiryId && (
                      <form action={startFaultFindAction.bind(null, j.enquiryId)} className="px-[18px] pb-3">
                        <button className="min-h-12 w-full rounded-[12px] border-2 border-van bg-white font-cond text-lg font-bold text-van" data-testid="job-fault-finder">Fault finder</button>
                      </form>
                    )}
                    {j.canOnMyWay && (
                      <div className="px-[18px] pb-3">
                        {j.onMyWayAt ? (
                          <p className="flex min-h-14 items-center justify-center rounded-[12px] bg-enamel font-cond text-xl font-bold text-van-2" data-testid="on-my-way-sent">
                            On my way – sent {new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false }).format(j.onMyWayAt)}
                          </p>
                        ) : (
                          <form action={onMyWayAction.bind(null, j.bookingId)}>
                            <button className="min-h-14 w-full rounded-[12px] bg-van font-cond text-xl font-bold text-white" data-testid="on-my-way">On my way</button>
                          </form>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ))}
      {pencilled.length > 0 && (
        <section aria-labelledby="pencilled-in" data-testid="pencilled-list">
          <h2 id="pencilled-in" className="px-[18px] pt-6 pb-1.5 font-cond text-[22px] font-semibold text-dim">Pencilled in</h2>
          <p className="px-[18px] pb-2 text-sm text-dim">Next year’s visits from your records. The customer is asked to confirm by text; YES books it.</p>
          <ul className="space-y-2 px-[10px]">
            {pencilled.flatMap((d) => d.jobs.map((j) => (
              <li key={j.bookingId} className="rounded-[12px] border-2 border-dashed border-steel bg-enamel" data-testid="pencilled-job">
                <Link href={j.href} className="flex min-h-[76px] items-center gap-4 px-[14px] py-3">
                  <span className="w-[5.5rem] shrink-0 font-cond text-[20px] leading-tight font-bold text-dim">{d.label}<span className="block text-[17px]">{j.when}</span></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold tracking-wide text-ochre-ink uppercase">Pencilled in</span>
                    <span className="block truncate font-cond text-[23px] leading-[1.05] font-bold text-van-2">{j.name}</span>
                    {j.area && <span className="block truncate text-base text-dim">{j.area}</span>}
                    <span className="block text-sm text-dim">{j.jobLabel}</span>
                  </span>
                </Link>
                <div className="flex flex-wrap items-center gap-2 px-[14px] pb-3">
                  <form action={movePencilledAction.bind(null, j.bookingId)} className="flex items-center gap-2">
                    <label className="sr-only" htmlFor={`move-${j.bookingId}`}>New day for {j.name}</label>
                    <input id={`move-${j.bookingId}`} type="date" name="date" required defaultValue={d.date} min={today} max={j.dueBy ?? undefined} className="min-h-12 rounded-[12px] border-2 border-steel bg-white px-2 text-van" />
                    <button className="min-h-12 rounded-[12px] bg-van px-4 font-cond text-lg font-bold text-white">Move</button>
                  </form>
                  <form action={removePencilledAction.bind(null, j.bookingId)}>
                    <button className="min-h-12 px-2 font-semibold text-alarm underline">Remove</button>
                  </form>
                </div>
              </li>
            )))}
          </ul>
        </section>
      )}
      {dueSoon.length > 0 && (
        <section aria-labelledby="due-soon" data-testid="due-soon">
          <h2 id="due-soon" className="px-[18px] pt-6 pb-1.5 font-cond text-[22px] font-semibold text-dim">Due soon</h2>
          <ul className="bg-white">
            {dueSoon.map((d) => (
              <li key={d.documentId} className="flex items-center gap-3 border-b border-steel px-[18px] py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-cond text-[23px] leading-[1.05] font-bold">{d.name}</span>
                  <span className="mt-0.5 block truncate text-base text-van-2">{d.address}</span>
                  <span className={`block text-sm ${d.days < 0 ? 'font-bold text-alarm' : 'text-dim'}`}>
                    {dueLabel(d.days)} · {longDate(d.dueDate)}{d.asked ? ' · Said YES' : d.reminded ? ' · Reminder sent' : ''}
                  </span>
                </span>
                <form action={bookInDueAction.bind(null, d.documentId)}>
                  <button className="min-h-12 rounded-[12px] bg-van px-4 font-cond text-lg font-bold text-white">{d.enquiryId ? 'Open' : 'Book in'}</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
