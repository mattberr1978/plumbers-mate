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
import { bookAnotherDayAction, onMyWayAction } from './actions';
import { JOB_CHIPS, parseRange } from '@/domain/date-range';
import { DateFilter } from '@/components/inbox/date-filter';
import { callLink, directionsLink } from '@/domain/phone-apps';
import { NewJobButton } from '@/components/inbox/new-job-button';
import { splitJobDays } from '@/domain/layout-hubs';
import { diaryDays, type DiaryDay } from '@/server/diary';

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
const CARD_JOBS = 3;

const FREE_WORDS = { free: 'Nothing booked yet', bank_holiday: 'Bank holiday', away: 'You’re away' } as const;

/** An empty working day: one slim row – tap the day for its page, or + Add to book straight into it. */
function FreeDay({ d }: { d: DiaryDay }) {
  return (
    <li className="flex min-h-[52px] items-center gap-3 rounded-[14px] border-2 border-dashed border-steel bg-white/60 pr-2 pl-4" data-testid="diary-free-day">
      <Link href={`/inbox/jobs/day/${d.date}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
        <b className="font-cond text-[19px]">{d.label}</b>
        <span className={`truncate text-[15px] ${d.free === 'free' ? 'text-dim' : 'font-semibold text-ochre-ink'}`}>{FREE_WORDS[d.free ?? 'free']}</span>
      </Link>
      <Link href={`/inbox/jobs/day/${d.date}/add`} className="flex min-h-11 shrink-0 items-center rounded-[10px] bg-van px-3 font-bold text-white" aria-label={`Add a job on ${d.label}`} data-testid="free-day-add">+ Add</Link>
    </li>
  );
}

/** N4: one coming day – where it is, how full, the first few jobs; tap for the day page. */
function DayCard({ d }: { d: DiaryDay }) {
  const visits = d.jobs.length;
  const pencilledN = d.jobs.filter((j) => j.pencilled).length;
  const free = Math.max(0, d.perDay - visits);
  const meta = [d.areas, `${visits} ${visits === 1 ? 'job' : 'jobs'}`, pencilledN ? `${pencilledN} pencilled` : null, free ? null : 'full']
    .filter(Boolean).join(' · ');
  const more = d.jobs.length - CARD_JOBS;
  return (
    <li className="rounded-[14px] border-2 border-steel bg-white" data-testid="diary-day">
      <Link href={`/inbox/jobs/day/${d.date}`} className="flex min-h-[52px] items-center gap-3 px-4 pt-2 pb-1" data-testid="day-map-link">
        <span className="min-w-0 flex-1">
          <h3 id={`day-${d.date}`} className="font-cond text-[21px] leading-tight font-bold">{d.label}</h3>
          {visits > 0 && <span className="mt-0.5 block text-[15px] text-dim">{meta}</span>}
        </span>
        <span aria-hidden className="text-2xl text-dim">›</span>
      </Link>
      {d.jobs.length > 0 && (
        <ul className="border-t border-steel px-4 py-1">
          {d.jobs.slice(0, CARD_JOBS).map((j) => (
            <li key={j.bookingId}>
              <Link href={j.href} className="flex min-h-10 items-center gap-3 text-[15.5px]">
                <span className="w-[4.6rem] shrink-0 font-cond text-[17px] font-bold">{j.when}</span>
                <span className="min-w-0 flex-1 truncate"><b>{j.name}</b>{j.pencilled && <span className="text-[14px] text-ochre-ink"> · pencilled</span>}</span>
              </Link>
            </li>
          ))}
          {more > 0 && <li><Link href={`/inbox/jobs/day/${d.date}`} className="flex min-h-10 items-center text-[15px] font-bold text-van underline">+ {more} more</Link></li>}
        </ul>
      )}
      {d.lists.map((l) => <ListLine key={l.id} l={l} />)}
    </li>
  );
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

/** One folded row in the Diary's "Still to sort" card: a title with its count, opened in place. */
function Fold({ title, count, sub, urgent, testId, children, open }: { title: string; count?: number; sub: string; urgent?: boolean; testId: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="group border-b border-steel last:border-b-0" data-testid={testId} open={open}>
      <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1"><b className="block text-[17px]">{title}</b><span className="block truncate text-[14.5px] text-dim">{sub}</span></span>
        {count !== undefined && <span className={`min-w-8 rounded-full px-2 py-0.5 text-center text-[15px] font-bold ${urgent ? 'bg-alarm text-white' : 'bg-enamel text-van'}`}>{count}</span>}
        <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-steel">{children}</div>
    </details>
  );
}

const small = 'flex min-h-11 items-center rounded-[10px] px-3 font-cond text-[17px] font-bold';

/**
 * N5: everything that isn't a booked day, folded into one card so the Diary stays one or two screens: customers who
 * didn't answer an offer, services and checks to book, visits pencilled in, and finding a date.
 */
function ToSort({ dueSoon: all, pencilled, findDate }: { dueSoon: DueSoon; pencilled: JobDay[]; findDate: React.ReactNode }) {
  const unanswered = all.filter((d) => d.state === 'unanswered');
  const toBook = all.filter((d) => d.state !== 'unanswered');
  const pencilledN = pencilled.reduce((k, d) => k + d.jobs.length, 0);
  const overdue = toBook.filter((d) => d.days < 0).length;
  if (!unanswered.length && !toBook.length && !pencilledN && !findDate) return null;
  return (
    <section aria-labelledby="to-sort" className="pt-5">
      <h2 id="to-sort" className="px-[18px] pb-1.5 font-cond text-[22px] font-bold">Still to sort</h2>
      <div className="mx-[10px] overflow-hidden rounded-[14px] border-2 border-steel bg-white">
        {unanswered.length > 0 && (
          <Fold title="Not answered" count={unanswered.length} urgent sub="Offered a day by text, no reply – give them a ring" testId="not-answered">
            <ul>{unanswered.map((d) => {
              const tel = d.phone ? callLink(d.phone) : null;
              return (
                <li key={d.documentId} className="flex items-center gap-3 border-b border-steel px-4 py-2 last:border-b-0">
                  <span className="min-w-0 flex-1"><b className="block truncate">{d.name}</b><span className="block truncate text-[14.5px] text-dim">{d.address.split(',')[0]}{d.offered ? ` · offered ${d.offered}` : ''}</span></span>
                  {tel && <a href={tel} className={`${small} bg-van text-white`}>Call</a>}
                </li>
              );
            })}</ul>
          </Fold>
        )}
        {toBook.length > 0 && (
          <Fold title="To book" count={toBook.length} urgent={overdue > 0} sub={overdue ? `${overdue} overdue · services and gas checks coming due` : 'Services and gas checks coming due'} testId="due-soon">
            <ul>{toBook.map((d) => (
              <li key={d.documentId} className="flex items-center gap-3 border-b border-steel px-4 py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{d.name}</b>
                  <span className={`block truncate text-[14.5px] ${d.days < 0 ? 'font-bold text-alarm' : 'text-dim'}`}>{dueLabel(d.days)} · {d.address.split(',')[0]}{d.state ? STATE_WORDS[d.state] : d.asked ? ' · Said YES' : ''}</span>
                </span>
                <form action={bookInDueAction.bind(null, d.documentId)}><button className={`${small} bg-van text-white`}>{d.enquiryId ? 'Open' : 'Book in'}</button></form>
              </li>
            ))}</ul>
          </Fold>
        )}
        {pencilledN > 0 && (
          <Fold title="Pencilled in" count={pencilledN} sub="Next visits from your records, not confirmed yet" testId="pencilled-list">
            <ul>{pencilled.flatMap((d) => d.jobs.map((j) => (
              <li key={j.bookingId} className="border-b border-steel last:border-b-0" data-testid="pencilled-job">
                <Link href={j.href} className="flex min-h-[52px] items-center gap-3 px-4 py-1.5">
                  <span className="w-[5.5rem] shrink-0 font-cond text-[16px] leading-tight font-bold text-dim">{d.label}<span className="block">{j.when}</span></span>
                  <span className="min-w-0 flex-1"><b className="block truncate">{j.name}</b><span className="block truncate text-[14.5px] text-dim">{[j.area?.split(',')[0], j.jobLabel.match(/confirm by text in \w+/)?.[0]].filter(Boolean).join(' · ')}</span></span>
                  <span aria-hidden className="text-dim">›</span>
                </Link>
              </li>
            )))}</ul>
          </Fold>
        )}
        {findDate}
      </div>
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
    // N4: the Diary – today in full, then each coming day as one card (each says where it is), then what's to book.
    const split = splitJobDays(days, today);
    const diary = range ? [] : await diaryDays(db, getProviders(db), eng, systemClock);
    const todayDay = diary.find((d) => d.date === today) ?? null;
    const coming = diary.filter((d) => d.date !== today);
    const findDate = booking && (
      <details className={`group bg-white ${range ? 'mx-[18px] mt-4 rounded-[12px]' : ''}`} data-testid="find-a-date" open={Boolean(range)}>
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden"><span className="flex-1"><b className="block text-[17px]">Find a date</b><span className="block text-[14.5px] text-dim">Look back or further ahead</span></span><span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span></summary>
        <div className="border-t border-steel pt-2 pb-4">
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
                  {plan && <div className="pb-3"><DayPlan plan={plan} /></div>}
                  {todayDay?.lists.map((l) => <ListLine key={l.id} l={l} />)}
                  {split.today ? (
                    <ul className="bg-white">
                      {split.today.jobs.map((j) => <JobItem key={j.bookingId} j={j} eng={eng} phoneAppsOn={phoneAppsOn} />)}
                    </ul>
                  ) : !todayDay?.lists.length && (
                    <p className="mx-[18px] rounded-[12px] bg-white px-4 py-5 text-center text-lg text-dim" data-testid={days.length === 0 && diary.every((d) => d.free) ? 'jobs-empty' : 'today-empty'}><NothingToday waiting={waiting} /></p>
                  )}
                </section>
                {coming.length > 0 && (
                  <section aria-labelledby="jobs-week-title" data-testid="jobs-week">
                    <h2 id="jobs-week-title" className="px-[18px] pt-6 pb-1.5 font-cond text-[24px] font-bold">Next two weeks</h2>
                    <ul className="space-y-2 px-[10px]">{coming.map((d) => (d.free ? <FreeDay key={d.date} d={d} /> : <DayCard key={d.date} d={d} />))}</ul>
                    <form action={bookAnotherDayAction} className="mx-[10px] mt-2 flex items-center gap-2 rounded-[14px] bg-white px-4 py-2" data-testid="another-day">
                      <label htmlFor="another-day" className="shrink-0 font-bold">Another day</label>
                      <input id="another-day" type="date" name="date" required min={today} className="min-h-11 min-w-0 flex-1 rounded-[10px] border-2 border-steel bg-white px-2 text-base" />
                      <button className="min-h-11 shrink-0 rounded-[10px] bg-van px-3 font-bold text-white">+ Add</button>
                    </form>
                  </section>
                )}
              </div>
            )}
            <ToSort dueSoon={dueSoon} pencilled={pencilled} findDate={findDate} />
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
