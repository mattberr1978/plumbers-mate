import Link from 'next/link';
import { JobTag } from '@/components/inbox/day-job';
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
import { FoldRow, Group, plainBtn, Row, StaticRow } from '@/components/ui/grouped';
import { ScrollToToday } from './scroll-to-today';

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


/** AP2: the time on the left of a Diary row – fixed width so names line up down the list. */
function Time({ when, dim }: { when: string; dim?: boolean }) {
  return <span className={`w-[4.25rem] shrink-0 text-[15px] font-semibold ${dim ? 'text-dim' : 'text-van'}`}>{when}</span>;
}

const smallBtn = 'flex min-h-11 shrink-0 items-center justify-center rounded-[12px] bg-enamel px-3 text-[15px] font-semibold text-van active:opacity-80';
const sentTime = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);

/** AP2: one of today's jobs – time, name and address, ›; Directions on the right; On my way underneath when it's due. */
function TodayRow({ j, phoneAppsOn }: { j: JobRow; phoneAppsOn: boolean }) {
  return (
    <li>
      <div className="flex items-center pr-4">
        <Link href={j.href} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 active:bg-enamel">
          <Time when={j.when} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px] leading-snug font-semibold text-van">{j.name}</span>
            <span className="block truncate text-[15px] leading-snug text-dim">{[j.many, j.area?.split(',')[0] || j.jobLabel].filter(Boolean).join(' · ')}</span>
          </span>
          <span aria-hidden className="shrink-0 pr-2 text-[20px] leading-none text-steel">›</span>
        </Link>
        {phoneAppsOn && j.area && <a href={directionsLink(j.area)} target="_blank" rel="noreferrer" className={smallBtn} data-testid="job-directions">Directions</a>}
      </div>
      {j.canOnMyWay && (
        <div className="px-4 pb-3">
          {j.onMyWayAt ? (
            <p className="flex min-h-11 items-center text-[15px] font-semibold text-go" data-testid="on-my-way-sent">On my way – sent {sentTime(j.onMyWayAt)} ✓</p>
          ) : (
            <form action={onMyWayAction.bind(null, j.bookingId)}>
              <button className={`${smallBtn} w-full`} data-testid="on-my-way">On my way</button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

/** N4: a list of addresses (Route day) on a day, as one row. */
function ListRow({ l }: { l: DiaryDay['lists'][number] }) {
  // oneDay: a contractor's jobs read as jobs – how many, whose (the tag), how many to go – not as a separate list.
  if (l.tag) return (
    <Link href={`/inbox/route/${l.id}`} data-testid="day-list" className="flex min-h-11 items-center gap-3 px-4 py-1.5 active:bg-enamel">
      <span className="min-w-0 flex-1 truncate text-[17px] font-semibold text-van">{l.total} {l.total === 1 ? 'job' : 'jobs'} <JobTag tag={l.tag} /></span>
      <span className="shrink-0 text-[15px] text-dim">{l.left ? `${l.left} to go` : 'all done ✓'}</span>
    </Link>
  );
  return <Row href={`/inbox/route/${l.id}`} testId="day-list" title={`List${l.title ? ` · ${l.title}` : ''}`} value={l.left ? `${l.left} of ${l.total} to go` : 'all finished ✓'} />;
}

/** Assumed: a coming day shows its first 3 jobs; the rest are on the day page ("+ N more"). */
const CARD_JOBS = 3;

const FREE_WORDS = { free: 'Free – add a job', bank_holiday: 'Bank holiday', away: 'You’re away' } as const;

/** AP2: a row inside a coming day – one line, 44px, time then name. */
const dayRow = 'flex min-h-11 items-center gap-3 px-4 py-1.5 active:bg-enamel';

/** AP2: one coming day as a group – where it is in the heading, its first jobs as rows, then "+ N more". */
function DayGroup({ d }: { d: DiaryDay }) {
  const n = d.total ?? d.jobs.length;
  const full = n >= d.perDay;
  const more = d.jobs.length - CARD_JOBS;
  return (
    <Group
      testId="diary-day"
      title={[d.label, d.areas].filter(Boolean).join(' · ')}
      action={<Link href={`/inbox/jobs/day/${d.date}`} className="-my-3 inline-flex min-h-11 items-center text-[15px] font-semibold text-cold-ink" data-testid="day-map-link">{n} {n === 1 ? 'job' : 'jobs'}{full ? ' · full' : ''} ›</Link>}
    >
      {d.jobs.slice(0, CARD_JOBS).map((j) => (
        <Link key={j.bookingId} href={j.href} className={dayRow}>
          <Time when={j.when} dim />
          <span className="min-w-0 flex-1 truncate text-[17px] font-semibold text-van">{j.name}{j.pencilled && <span className="text-[15px] font-normal text-ochre-ink"> · pencilled</span>}{j.many && <span className="text-[15px] font-normal text-dim"> · {j.many}</span>}</span>
        </Link>
      ))}
      {more > 0 && <Link href={`/inbox/jobs/day/${d.date}`} className={`${dayRow} text-[15px] font-semibold text-cold-ink`}>+ {more} more</Link>}
      {d.lists.map((l) => <ListRow key={l.id} l={l} />)}
    </Group>
  );
}

/** AP2: empty working days in a row share one quiet group – one row each, the whole row adds a job that day. */
function FreeDays({ days }: { days: DiaryDay[] }) {
  return (
    <Group>
      {days.map((d) => (
        <Link key={d.date} href={`/inbox/jobs/day/${d.date}/add`} className={dayRow} aria-label={`Add a job on ${d.label}`} data-testid="diary-free-day">
          <span className="w-[6.5rem] shrink-0 text-[15px] font-semibold text-dim">{d.label}</span>
          <span className={`min-w-0 flex-1 truncate text-[15px] ${d.free === 'free' ? 'text-dim' : 'font-semibold text-ochre-ink'}`} data-testid="free-day-add">{FREE_WORDS[d.free ?? 'free']}</span>
          <span aria-hidden className="shrink-0 text-[20px] leading-none text-steel">›</span>
        </Link>
      ))}
    </Group>
  );
}

/** Busy days one group each; free days next to each other share one. */
function comingGroups(days: DiaryDay[]): DiaryDay[][] {
  const out: DiaryDay[][] = [];
  for (const d of days) {
    const last = out[out.length - 1];
    if (d.free && last?.[0].free) last.push(d); else out.push([d]);
  }
  return out;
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

const chip = (n: number, urgent?: boolean) => <span className={`min-w-8 rounded-full px-2 py-0.5 text-center text-[15px] font-semibold ${urgent ? 'bg-alarm text-white' : 'bg-enamel text-van'}`}>{n}</span>;
const small = 'flex min-h-11 shrink-0 items-center rounded-[12px] bg-enamel px-3 text-[15px] font-semibold text-van';

/**
 * N5 + AP2: everything that isn't a booked day, folded into one "Still to sort" row so the Diary stays short:
 * customers who didn't answer an offer, services and checks to book, and visits pencilled in. Find a date sits under it.
 */
function ToSort({ dueSoon: all, pencilled, findDate }: { dueSoon: DueSoon; pencilled: JobDay[]; findDate: React.ReactNode }) {
  const unanswered = all.filter((d) => d.state === 'unanswered');
  const toBook = all.filter((d) => d.state !== 'unanswered');
  const pencilledN = pencilled.reduce((k, d) => k + d.jobs.length, 0);
  const overdue = toBook.filter((d) => d.days < 0).length;
  const total = unanswered.length + toBook.length + pencilledN;
  if (!total && !findDate) return null;
  const urgent = unanswered.length > 0 || overdue > 0;
  return (
    <Group>
      {total > 0 && (
        <FoldRow testId="to-sort" title="Still to sort" sub={urgent ? [unanswered.length && `${unanswered.length} not answered`, overdue && `${overdue} overdue`].filter(Boolean).join(' · ') : 'To book and pencilled in'} value={chip(total, urgent)}>
          <div className="divide-y divide-steel/70 pl-4">
            {unanswered.length > 0 && (
              <FoldRow title="Not answered" value={chip(unanswered.length, true)} sub="Offered a day by text, no reply – give them a ring" testId="not-answered">
                <ul className="divide-y divide-steel/70">{unanswered.map((d) => {
                  const tel = d.phone ? callLink(d.phone) : null;
                  return (
                    <li key={d.documentId} className="flex min-h-[52px] items-center gap-3 px-4 py-2">
                      <span className="min-w-0 flex-1"><b className="block truncate text-[17px] font-semibold">{d.name}</b><span className="block truncate text-[15px] text-dim">{d.address.split(',')[0]}{d.offered ? ` · offered ${d.offered}` : ''}</span></span>
                      {tel && <a href={tel} className={small}>Call</a>}
                    </li>
                  );
                })}</ul>
              </FoldRow>
            )}
            {toBook.length > 0 && (
              <FoldRow title="To book" value={chip(toBook.length, overdue > 0)} sub={overdue ? `${overdue} overdue · services and gas checks` : 'Services and gas checks coming due'} testId="due-soon">
                <ul className="divide-y divide-steel/70">{toBook.map((d) => (
                  <li key={d.documentId} className="flex min-h-[52px] items-center gap-3 px-4 py-2">
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[17px] font-semibold">{d.name}</b>
                      <span className={`block truncate text-[15px] ${d.days < 0 ? 'font-semibold text-alarm' : 'text-dim'}`}>{dueLabel(d.days)} · {d.address.split(',')[0]}{d.state ? STATE_WORDS[d.state] : d.asked ? ' · Said YES' : ''}</span>
                    </span>
                    <form action={bookInDueAction.bind(null, d.documentId)}><button className={small}>{d.enquiryId ? 'Open' : 'Book in'}</button></form>
                  </li>
                ))}</ul>
              </FoldRow>
            )}
            {pencilledN > 0 && (
              <FoldRow title="Pencilled in" count={pencilledN} sub="Next visits from your records, not confirmed yet" testId="pencilled-list">
                <ul className="divide-y divide-steel/70">{pencilled.flatMap((d) => d.jobs.map((j) => (
                  <li key={j.bookingId} data-testid="pencilled-job">
                    <Link href={j.href} className="flex min-h-[52px] items-center gap-3 px-4 py-1.5 active:bg-enamel">
                      <span className="w-[5.5rem] shrink-0 text-[15px] leading-tight font-semibold text-dim">{d.label}<span className="block font-normal">{j.when}</span></span>
                      <span className="min-w-0 flex-1"><b className="block truncate text-[17px] font-semibold">{j.name}</b><span className="block truncate text-[15px] text-dim">{[j.area?.split(',')[0], j.jobLabel.match(/confirm by text in \w+/)?.[0]].filter(Boolean).join(' · ')}</span></span>
                      <span aria-hidden className="text-[20px] text-steel">›</span>
                    </Link>
                  </li>
                )))}</ul>
              </FoldRow>
            )}
          </div>
        </FoldRow>
      )}
      {findDate}
    </Group>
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
    // AP2: booking any date lives in the Find a date fold.
    const anotherDay = booking && (
      <form action={bookAnotherDayAction} className="flex min-h-[52px] items-center gap-2 px-4 py-1.5" data-testid="another-day">
        <label htmlFor="another-day" className="shrink-0 text-[17px] font-semibold">Another day</label>
        <input id="another-day" type="date" name="date" required min={today} className="min-h-11 min-w-0 flex-1 rounded-[12px] bg-enamel px-2 text-base" />
        <button className={small}>+ Add</button>
      </form>
    );
    const findDate = booking && (
      <FoldRow testId="find-a-date" open={Boolean(range)} title="Find a date" sub="Any day ahead, or look back">
        {!range && anotherDay}
        <div className="border-t border-steel/70 pt-2 pb-4">
          <DateFilter path="/inbox/jobs" chips={JOB_CHIPS} state={sp} jump resultCount={days.length} active={Boolean(range)} remember={false} />
        </div>
      </FoldRow>
    );
    const todayJobs = split.today?.jobs ?? [];
    const planLine = plan && (plan.changed
      ? `Best order: ${plan.suggested.map((j) => j.name).join(', ')} · About ${plan.totalMinutes} min driving${plan.complete ? '' : ' or more'}`
      : `About ${plan.totalMinutes} min driving${plan.complete ? '' : ' or more'} – already in the best order`);
    const empty = !todayJobs.length && !todayDay?.lists.length;
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-24">
        <AppHeader title="Diary" sub={booking ? (range ? 'Jobs on the days you picked' : 'Today, then the next two weeks') : 'Coming up'} right={<NewJobButton />} />
        {error && <p role="alert" className="mx-4 mt-3 font-semibold text-alarm">{error}</p>}
        {moved && <p role="status" className="mx-4 mt-3 font-semibold text-go">Moved ✓</p>}
        {range ? (
          <>
            <Group>{findDate}</Group>
            <p className="px-4 pt-3"><Link href="/inbox/jobs" className={plainBtn}>‹ Back to today</Link></p>
            {days.length > 0 && <div data-testid="jobs-list"><Days days={days} eng={eng} phoneAppsOn={phoneAppsOn} /></div>}
            <ScrollToToday id={`day-${today}`} />
          </>
        ) : (
          <>
            {booking && (
              <div data-testid="jobs-list">
                <div id="diary-today" data-testid="jobs-today">
                  <Group
                    testId={plan ? 'day-plan' : undefined}
                    title={`Today${(todayDay?.total ?? todayJobs.length) ? ` · ${todayDay?.total ?? todayJobs.length}` : ''}`}
                    action={<Link href={`/inbox/jobs/day/${today}`} className="-my-3 inline-flex min-h-11 items-center text-[15px] font-semibold text-cold-ink" data-testid="open-today">Map &amp; day ›</Link>}
                    footer={planLine && <span data-testid="day-plan-total">{planLine}</span>}
                  >
                    {todayDay?.lists.map((l) => <ListRow key={l.id} l={l} />)}
                    {todayJobs.length > 0 && <ol className="divide-y divide-steel/70">{todayJobs.map((j) => <TodayRow key={j.bookingId} j={j} phoneAppsOn={phoneAppsOn} />)}</ol>}
                    {empty && <StaticRow testId={days.length === 0 && diary.every((d) => d.free) ? 'jobs-empty' : 'today-empty'} title="Nothing booked today" sub={<NothingToday waiting={waiting} />} />}
                  </Group>
                </div>
                {coming.length > 0 && (
                  <section aria-labelledby="jobs-week-title" data-testid="jobs-week">
                    <h2 id="jobs-week-title" className="sr-only">Next two weeks</h2>
                    <div className="[&>section]:mt-2">
                      {comingGroups(coming).map((g) => (g[0].free ? <FreeDays key={g[0].date} days={g} /> : <DayGroup key={g[0].date} d={g[0]} />))}
                    </div>
                  </section>
                )}
              </div>
            )}
            <div className="[&>section]:mt-4"><ToSort dueSoon={dueSoon} pencilled={pencilled} findDate={findDate} /></div>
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
