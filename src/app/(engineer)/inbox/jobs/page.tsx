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
import { onMyWayAction } from './actions';
import { JOB_CHIPS, parseRange } from '@/domain/date-range';
import { DateFilter } from '@/components/inbox/date-filter';
import { callLink, directionsLink } from '@/domain/phone-apps';
import { NewJobButton } from '@/components/inbox/new-job-button';
import { splitJobDays } from '@/domain/layout-hubs';
import { roundsOf } from '@/server/rounds';
import { diaryDays, type DiaryDay } from '@/server/diary';
import type { Providers } from '@/providers';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Diary' };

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

/** N4: "Service day · Lee & Eltham". */
function ServiceBadge({ areas }: { areas: string }) {
  return <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#e6f3ec] px-2 py-0.5 text-[15px] font-bold text-go" data-testid="service-badge"><span aria-hidden>●</span>Service day · {areas}</span>;
}

/** N4: a list of addresses (Route day) on a day. */
function ListLine({ l }: { l: DiaryDay['lists'][number] }) {
  return (
    <Link href={`/inbox/route/${l.id}`} className="mx-[18px] mb-2 flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] border-2 border-cold bg-white px-3 py-2" data-testid="day-list">
      <span><b className="block">List{l.title ? ` · ${l.title}` : ''}</b><span className="text-[15px] text-dim">{l.total} addresses · {l.left ? `${l.left} to go` : 'all finished ✓'}</span></span>
      <span aria-hidden className="text-dim">›</span>
    </Link>
  );
}

/** Assumed: a day card shows its first 4 jobs; the rest are on the day page. */
const CARD_JOBS = 4;

/** N4: one coming day – what kind of day, how full, the first few jobs; tap for the day page. */
function DayCard({ d }: { d: DiaryDay }) {
  const visits = d.jobs.length;
  const pencilledN = d.jobs.filter((j) => j.pencilled).length;
  const firm = visits - pencilledN;
  const free = Math.max(0, d.perDay - visits);
  const meta = d.service
    ? `${visits} of ${d.perDay} booked${pencilledN ? ` (${firm} confirmed, ${pencilledN} pencilled)` : ''}${free ? ` · ${free} free` : ' · full'}`
    : `${visits} ${visits === 1 ? 'job' : 'jobs'}`;
  const more = d.jobs.length - CARD_JOBS;
  return (
    <li className={`rounded-[14px] border-2 bg-white ${d.service ? 'border-go' : 'border-steel'}`} data-testid="diary-day">
      <Link href={`/inbox/jobs/day/${d.date}`} className="flex min-h-[60px] items-center gap-3 px-4 pt-2.5 pb-1.5" data-testid={d.service ? 'round-row' : 'day-map-link'}>
        <span className="min-w-0 flex-1">
          <h3 id={`day-${d.date}`} className="font-cond text-[23px] leading-tight font-bold">{d.label}</h3>
          {d.service && <ServiceBadge areas={d.service} />}
          {(visits > 0 || d.service) && <span className="mt-0.5 block text-[15px] text-dim">{meta}</span>}
        </span>
        <span aria-hidden className="text-2xl text-dim">›</span>
      </Link>
      {d.jobs.length > 0 && (
        <ul className="border-t border-steel px-4 py-1">
          {d.jobs.slice(0, CARD_JOBS).map((j) => (
            <li key={j.bookingId}>
              <Link href={j.href} className="flex min-h-11 items-center gap-3 text-[16px]">
                <span className="w-[5.2rem] shrink-0 font-cond text-[18px] font-bold">{j.when}</span>
                <span className="min-w-0 flex-1 truncate"><b>{j.name}</b>{j.pencilled && <span className="text-[14px] text-ochre-ink"> · pencilled</span>}</span>
              </Link>
            </li>
          ))}
          {more > 0 && <li><Link href={`/inbox/jobs/day/${d.date}`} className="flex min-h-11 items-center font-bold text-van underline">+ {more} more</Link></li>}
        </ul>
      )}
      {d.lists.map((l) => <ListLine key={l.id} l={l} />)}
      {d.service && visits === 0 && !d.lists.length && <p className="px-4 pb-3 text-[15px] text-dim">Nothing booked yet – open the day to fill it.</p>}
    </li>
  );
}

/** "Tue Lee & Eltham · Wed Blackheath" for the Diary's Service days link. */
async function serviceDaysSummary(p: Pick<Providers, 'postcodes'>, eng: Engineer): Promise<string | null> {
  if (!isFeatureOn(eng, 'serviceRounds')) return null;
  const areas = roundsOf(eng).areas.filter((a) => a.days.length);
  if (!areas.length) return 'Set which day you’re in each area';
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const parts: string[] = [];
  for (const d of [1, 2, 3, 4, 5, 6]) {
    const here = areas.filter((a) => a.days.includes(d));
    if (!here.length) continue;
    const ns: string[] = [];
    for (const a of here) { const n = (await p.postcodes.lookup(a.outcode).catch(() => null))?.areaName ?? a.outcode; if (!ns.includes(n)) ns.push(n); }
    parts.push(`${names[d]} ${ns.join(' & ')}`);
  }
  return parts.join(' · ');
}

/** Next year's visits pencilled in from records – the customer is offered the day by text before it. Each opens its visit. */
function Pencilled({ pencilled, soft }: { pencilled: JobDay[]; today: string; soft?: boolean }) {
  const n = pencilled.reduce((k, d) => k + d.jobs.length, 0);
  if (n === 0) return null;
  return (
    <details className="mt-4 border-y border-steel bg-white" data-testid="pencilled-list">
      <summary className="flex min-h-[56px] cursor-pointer items-center justify-between px-[18px]">
        <span><b className="block font-cond text-[21px]">Pencilled in{soft ? ` (${n})` : ''}</b><span className="text-[15px] text-dim">Next visits from your records, not confirmed yet</span></span><span aria-hidden className="text-dim">›</span>
      </summary>
      <ul>
        {pencilled.flatMap((d) => d.jobs.map((j) => (
          <li key={j.bookingId} className="border-t border-steel" data-testid="pencilled-job">
            <Link href={j.href} className="flex min-h-[60px] items-center gap-3 px-[18px] py-2">
              <span className="w-[6rem] shrink-0 font-cond text-[17px] leading-tight font-bold text-dim">{d.label}<span className="block">{j.when}</span></span>
              <span className="min-w-0 flex-1"><b className="block truncate">{j.name}</b>{j.area && <span className="block truncate text-[15px] text-dim">{j.area}</span>}<span className="block text-sm text-dim">{j.jobLabel}</span></span>
              <span aria-hidden className="text-dim">›</span>
            </Link>
          </li>
        )))}
      </ul>
    </details>
  );
}

/** Assumed: the first 6 to book show; the rest fold away. */
const TO_BOOK_SHOWN = 6;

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
      <h2 id="due-soon" className="px-[18px] pt-6 pb-1.5 font-cond text-[24px] font-bold">To book</h2>
      <p className="px-[18px] pb-2 text-[15px] text-dim">Services and gas checks coming due.</p>
      <ul className="bg-white">
        {dueSoon.slice(0, TO_BOOK_SHOWN).map((d) => (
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
      {dueSoon.length > TO_BOOK_SHOWN && (
        <details className="bg-white" data-testid="to-book-more">
          <summary className="flex min-h-12 cursor-pointer items-center px-[18px] font-bold text-van underline">Show all {dueSoon.length}</summary>
          <ul>
            {dueSoon.slice(TO_BOOK_SHOWN).map((d) => (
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
        </details>
      )}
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

  if (layoutOn(eng)) {
    // N4: the Diary – today in full, then each coming day as one card (service days say so), then what's to book.
    const split = splitJobDays(days, today);
    const diary = range ? [] : await diaryDays(db, getProviders(db), eng, systemClock);
    const todayDay = diary.find((d) => d.date === today) ?? null;
    const coming = diary.filter((d) => d.date !== today);
    const serviceSummary = await serviceDaysSummary(getProviders(db), eng);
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
        <AppHeader title="Diary" sub={booking ? (range ? 'Jobs on the days you picked' : 'Today, then the next two weeks') : 'Coming up'} right={<NewJobButton />} />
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
                  <div className="flex items-baseline justify-between gap-3 px-[18px] pt-4 pb-1.5">
                    <h2 id="jobs-today-title" className="font-cond text-[24px] font-bold">Today{split.today ? ` · ${split.today.jobs.length}` : ''}</h2>
                    <Link href={`/inbox/jobs/day/${today}`} className="flex min-h-11 items-center font-bold text-van underline" data-testid="open-today">Map &amp; day ›</Link>
                  </div>
                  {todayDay?.service && <p className="px-[18px] pb-2"><ServiceBadge areas={todayDay.service} /></p>}
                  {plan && <div className="pb-3"><DayPlan plan={plan} /></div>}
                  {todayDay?.lists.map((l) => <ListLine key={l.id} l={l} />)}
                  {split.today ? (
                    <ul className="bg-white">
                      {split.today.jobs.map((j) => <JobItem key={j.bookingId} j={j} eng={eng} phoneAppsOn={phoneAppsOn} />)}
                    </ul>
                  ) : !todayDay?.lists.length && (
                    <p className="mx-[18px] rounded-[12px] bg-white px-4 py-5 text-center text-lg text-dim" data-testid={days.length === 0 && diary.length === 0 ? 'jobs-empty' : 'today-empty'}><NothingToday waiting={waiting} /></p>
                  )}
                </section>
                {coming.length > 0 && (
                  <section aria-labelledby="jobs-week-title" data-testid="jobs-week">
                    <h2 id="jobs-week-title" className="px-[18px] pt-6 pb-1.5 font-cond text-[24px] font-bold">Next two weeks</h2>
                    <ul className="space-y-2 px-[10px]">{coming.map((d) => <DayCard key={d.date} d={d} />)}</ul>
                  </section>
                )}
              </div>
            )}
            <DueSoonList dueSoon={dueSoon} />
            <Pencilled pencilled={pencilled} today={today} soft />
            {findDate}
            {serviceSummary && (
              <Link href="/inbox/settings/rounds" className="mx-[18px] mt-4 flex min-h-[56px] items-center justify-between gap-3 rounded-[12px] bg-white px-4 py-2" data-testid="service-days-link">
                <span><b className="block">Service days</b><span className="text-[15px] text-dim">{serviceSummary}</span></span><span aria-hidden className="text-dim">Change ›</span>
              </Link>
            )}
          </>
        )}
        <AppTabs eng={eng} active="jobs" />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Jobs" sub={booking ? (range ? 'Jobs on the days you picked' : "Everything booked, soonest first") : "Coming up"} right={<NewJobButton />} />
      {error && <p role="alert" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
      {moved && <p role="status" className="mx-[18px] mt-3 rounded-[12px] bg-white p-4 font-semibold text-van">Moved ✓</p>}
      {booking && <DateFilter path="/inbox/jobs" chips={JOB_CHIPS} state={sp} jump resultCount={days.length} active={Boolean(range)} />}
      {plan && <DayPlan plan={plan} />}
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
