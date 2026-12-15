import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { systemClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { listDueSoon, remindersOn } from '@/server/reminders';
import { dueLabel } from '@/domain/reminders';
import { longDate } from '@/domain/gsr';
import { bookInDueAction } from '../actions';
import { listInbox } from '@/server/inbox';
import { listJobs, planToday, type JobDay, type JobRow, type TodayPlan } from '@/server/jobs';
import { getProviders } from '@/providers';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { TravelMinutes } from '@/components/inbox/bits';
import { travelBand } from '@/domain/travel';
import { londonDate } from '@/domain/time';
import { onMyWayAction, movePencilledAction, removePencilledAction } from './actions';
import { JOB_CHIPS, parseRange } from '@/domain/date-range';
import { DateFilter } from '@/components/inbox/date-filter';
import { callLink, directionsLink } from '@/domain/phone-apps';
import { NewJobButton } from '@/components/inbox/new-job-button';
import { splitJobDays } from '@/domain/layout-hubs';
import { comingRoundDays, type ComingRoundDay } from '@/server/rounds';
import { config } from '@/config';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Jobs' };

type DueSoon = Awaited<ReturnType<typeof listDueSoon>>;

function DayPlan({ plan }: { plan: TodayPlan }) {
  return (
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
  );
}

function JobItem({ j, eng, phoneAppsOn }: { j: JobRow; eng: Engineer; phoneAppsOn: boolean }) {
  return (
    <li className="border-b border-steel">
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
  );
}

function Days({ days, eng, phoneAppsOn, Heading = 'h2' }: { days: JobDay[]; eng: Engineer; phoneAppsOn: boolean; Heading?: 'h2' | 'h3' }) {
  const maps = isFeatureOn(eng, 'serviceRounds');
  return days.map((d, i) => (
    <section key={d.date} aria-labelledby={`day-${d.date}`}>
      {d.later && !days[i - 1]?.later && <p className="mt-3 border-t-2 border-steel px-[18px] pt-3 text-[15px] font-bold text-dim">After this week</p>}
      {maps ? (
        <div className="flex items-baseline justify-between gap-3 px-[18px] pt-4 pb-1.5">
          <Heading id={`day-${d.date}`} className="font-cond text-[22px] font-semibold text-dim">{d.label}</Heading>
          {/* SR3: that day's map and driving times. */}
          <Link href={`/inbox/jobs/day/${d.date}`} className="flex min-h-11 items-center font-bold text-van underline" data-testid="day-map-link">Map &amp; route ›</Link>
        </div>
      ) : (
        <Heading id={`day-${d.date}`} className="px-[18px] pt-4 pb-1.5 font-cond text-[22px] font-semibold text-dim">{d.label}</Heading>
      )}
      <ul className="bg-white">
        {d.jobs.map((j) => <JobItem key={j.bookingId} j={j} eng={eng} phoneAppsOn={phoneAppsOn} />)}
      </ul>
    </section>
  ));
}

/** SR3: the coming round days, how full each is, and the driving – each opens its day page. */
function RoundRow({ d }: { d: ComingRoundDay }) {
  return (
    <li className="border-b border-steel">
      <Link href={`/inbox/jobs/day/${d.date}`} className="flex min-h-[60px] items-center gap-3 px-[18px] py-2 active:bg-enamel" data-testid="round-row">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-cond text-[21px] leading-tight font-bold">{d.title}</span>
          <span className="block text-base text-van-2">
            {d.booked + d.pencilled} of {d.perDay}{d.totalMinutes !== null ? ` · ${d.estimated ? 'about ' : ''}${d.totalMinutes} min driving` : ''}
          </span>
        </span>
        <span aria-hidden className="text-2xl text-dim">›</span>
      </Link>
    </li>
  );
}

/** Assumed: the next 3 round days show; the rest of the 4 weeks fold away so "This week" stays near the top. */
const ROUNDS_SHOWN = 3;

/** SR3: the coming round days, how full each is, and the driving – each opens its day page. */
function YourRounds({ days }: { days: ComingRoundDay[] }) {
  if (days.length === 0) return null;
  const rest = days.slice(ROUNDS_SHOWN);
  return (
    <section aria-labelledby="your-rounds" data-testid="your-rounds">
      <h2 id="your-rounds" className="px-[18px] pt-6 pb-1.5 font-cond text-[24px] font-bold">Your rounds</h2>
      <ul className="bg-white">
        {days.slice(0, ROUNDS_SHOWN).map((d) => <RoundRow key={d.date} d={d} />)}
      </ul>
      {rest.length > 0 && (
        <details className="bg-white" data-testid="more-rounds">
          <summary className="flex min-h-12 cursor-pointer items-center px-[18px] font-bold text-van underline">{rest.length} more round {rest.length === 1 ? 'day' : 'days'}</summary>
          <ul>{rest.map((d) => <RoundRow key={d.date} d={d} />)}</ul>
        </details>
      )}
    </section>
  );
}

function Pencilled({ pencilled, today, soft }: { pencilled: JobDay[]; today: string; soft?: boolean }) {
  if (pencilled.length === 0) return null;
  return (
    <section aria-labelledby="pencilled-in" data-testid="pencilled-list">
      <h2 id="pencilled-in" className="px-[18px] pt-6 pb-1.5 font-cond text-[22px] font-semibold text-dim">Pencilled in{soft ? ` (${pencilled.reduce((n, d) => n + d.jobs.length, 0)})` : ''}</h2>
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
  );
}

const STATE_WORDS = { offered: ' · Day offered', choosing: ' · Picking another day', booked: ' · Booked', unanswered: '' } as const;

/** SR2: round offers with no reply after the nudge – Gary rings them. */
function NotAnswered({ rows }: { rows: DueSoon }) {
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="not-answered" data-testid="not-answered">
      <h2 id="not-answered" className="px-[18px] pt-6 pb-1.5 font-cond text-[22px] font-semibold text-dim">Not answered – give them a ring</h2>
      <ul className="bg-white">
        {rows.map((d) => {
          const tel = d.phone ? callLink(d.phone) : null;
          return (
            <li key={d.documentId} className="flex items-center gap-3 border-b border-steel px-[18px] py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-cond text-[23px] leading-[1.05] font-bold">{d.name}</span>
                <span className="mt-0.5 block truncate text-base text-van-2">{d.address}</span>
                {d.offered && <span className="block text-sm text-dim">Offered {d.offered}</span>}
              </span>
              {tel && <a href={tel} className="flex min-h-12 items-center rounded-[12px] bg-van px-4 font-cond text-lg font-bold text-white">Call</a>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DueSoonList({ dueSoon: all }: { dueSoon: DueSoon }) {
  const unanswered = all.filter((d) => d.state === 'unanswered');
  const dueSoon = all.filter((d) => d.state !== 'unanswered');
  if (all.length === 0) return null;
  return (
    <>
    <NotAnswered rows={unanswered} />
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
                {dueLabel(d.days)} · {longDate(d.dueDate)}{d.state ? `${STATE_WORDS[d.state]}${d.offered ? ` ${d.offered}` : ''}` : d.asked ? ' · Said YES' : d.reminded ? ' · Reminder sent' : ''}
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
    </>
  );
}

function NothingToday({ waiting }: { waiting: number }) {
  return waiting > 0
    ? <>Nothing booked today – <Link href="/inbox" className="font-bold text-van underline">{waiting} {waiting === 1 ? 'enquiry' : 'enquiries'} waiting</Link></>
    : <>Nothing booked today – <Link href="/inbox" className="font-bold text-van underline">check your inbox</Link></>;
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ error?: string; moved?: string; range?: string; from?: string; to?: string }> }) {
  const { error, moved } = await searchParams;
  const eng = await requireEngineer();
  const booking = isFeatureOn(eng, 'bookIt');
  const phoneAppsOn = isFeatureOn(eng, 'phoneApps');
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
  // SR3: the demo's road times are free; for real engineers the list uses cached times only (the day page fetches them).
  const rounds = range ? [] : await comingRoundDays(db, getProviders(db), eng, systemClock, 4, { askRoad: config().GEO !== 'live' });

  if (layoutOn(eng)) {
    // N3: Today first (with the day plan and On my way), then this week, then pencilled in and due soon; dates behind Find a date.
    const split = splitJobDays(days, today);
    const findDate = booking && (
      <details className="mx-[18px] mt-4 rounded-[12px] bg-white" data-testid="find-a-date" open={Boolean(range)}>
        <summary className="flex min-h-[56px] cursor-pointer items-center justify-between px-4 text-[17px] font-bold">Find a date <span aria-hidden className="text-dim">›</span></summary>
        <div className="pb-4">
          <DateFilter path="/inbox/jobs" chips={JOB_CHIPS} state={sp} jump resultCount={days.length} active={Boolean(range)} remember={false} />
        </div>
      </details>
    );
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="Jobs" sub={booking ? (range ? 'Jobs on the days you picked' : 'Today first, then the week') : 'Coming up'} right={<span className="flex shrink-0 gap-2">{isFeatureOn(eng, 'routeDay') && <Link href="/inbox/route" className="inline-flex min-h-11 items-center rounded-[12px] border-2 border-van-mute px-3 text-base font-bold text-white" data-testid="route-day-link">Route day</Link>}<NewJobButton /></span>} />
        {error && <p role="alert" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
        {moved && <p role="status" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-van">Moved ✓</p>}
        {range ? (
          <>
            {findDate}
            <p className="px-[18px] pt-3"><Link href="/inbox/jobs" className="flex min-h-12 items-center font-bold text-van underline">‹ Back to today</Link></p>
            {days.length > 0 && <div data-testid="jobs-list"><Days days={days} eng={eng} phoneAppsOn={phoneAppsOn} /></div>}
          </>
        ) : (
          <>
            {booking && (
              <div data-testid="jobs-list">
                <section aria-labelledby="jobs-today-title" data-testid="jobs-today">
                  <h2 id="jobs-today-title" className="px-[18px] pt-4 pb-1.5 font-cond text-[24px] font-bold">Today{split.today ? ` · ${split.today.jobs.length}` : ''}</h2>
                  {plan && <div className="pb-3"><DayPlan plan={plan} /></div>}
                  {split.today ? (
                    <ul className="bg-white">
                      {split.today.jobs.map((j) => <JobItem key={j.bookingId} j={j} eng={eng} phoneAppsOn={phoneAppsOn} />)}
                    </ul>
                  ) : (
                    <p className="mx-[18px] rounded-[12px] bg-white px-4 py-5 text-center text-lg text-dim" data-testid={days.length === 0 ? 'jobs-empty' : 'today-empty'}><NothingToday waiting={waiting} /></p>
                  )}
                </section>
                <YourRounds days={rounds} />
                {split.week.length + split.later.length > 0 && (
                  <section aria-labelledby="jobs-week-title" data-testid="jobs-week">
                    <h2 id="jobs-week-title" className="px-[18px] pt-6 font-cond text-[24px] font-bold">This week</h2>
                    {split.week.length === 0 && <p className="px-[18px] pt-1 text-dim">Nothing else booked this week.</p>}
                    <Days days={[...split.week, ...split.later]} eng={eng} phoneAppsOn={phoneAppsOn} Heading="h3" />
                  </section>
                )}
              </div>
            )}
            <Pencilled pencilled={pencilled} today={today} soft />
            <DueSoonList dueSoon={dueSoon} />
            {findDate}
          </>
        )}
        <AppTabs eng={eng} active="jobs" />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Jobs" sub={booking ? (range ? 'Jobs on the days you picked' : "Everything booked, soonest first") : "Coming up"} right={<span className="flex shrink-0 gap-2">{isFeatureOn(eng, 'routeDay') && <Link href="/inbox/route" className="inline-flex min-h-11 items-center rounded-[12px] border-2 border-van-mute px-3 text-base font-bold text-white" data-testid="route-day-link">Route day</Link>}<NewJobButton /></span>} />
      {error && <p role="alert" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
      {moved && <p role="status" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-van">Moved ✓</p>}
      {booking && <DateFilter path="/inbox/jobs" chips={JOB_CHIPS} state={sp} jump resultCount={days.length} active={Boolean(range)} />}
      {plan && <DayPlan plan={plan} />}
      <YourRounds days={rounds} />
      {booking && (days.length === 0 ? (
        range ? null : (
        <p className="px-8 py-12 text-center text-lg text-dim" data-testid="jobs-empty">
          <NothingToday waiting={waiting} />
        </p>
        )
      ) : (
        <div data-testid="jobs-list">
          <Days days={days} eng={eng} phoneAppsOn={phoneAppsOn} />
        </div>
      ))}
      <Pencilled pencilled={pencilled} today={today} />
      <DueSoonList dueSoon={dueSoon} />
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
