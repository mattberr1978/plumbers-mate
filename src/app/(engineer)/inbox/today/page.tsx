import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { money } from '@/domain/contract-pay';
import { directionsLink } from '@/domain/phone-apps';
import { systemClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import type { InboxRow } from '@/server/inbox';
import { requireEngineer } from '@/server/session';
import { todayHomeOn, todayView, type ContractToday, type ListSummary, type TodayCaller, type TodayView } from '@/server/today';
import { FlagBadges, whenLabel } from '@/components/inbox/bits';
import StatusBar from '@/components/inbox/status-bar';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { Group, Row, StaticRow, plainBtn, primaryBtn, secondaryBtn } from '@/components/ui/grouped';
import { DayJobRow, JobTag } from '@/components/inbox/day-job';
import type { OneDayView } from '@/server/day-jobs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Today', manifest: '/manifest.webmanifest' };

const NEW_LIST = '/inbox/route?new=1';
const SLOT_BADGE = { am: 'bg-cold-soft text-cold-ink', pm: 'bg-[#e6f3ec] text-go', any: 'bg-enamel text-dim' } as const;
const SLOT_WORD = { am: 'AM', pm: 'PM', any: 'Any time' } as const;
const CALLER_FLAGS = ['vulnerable', 'no_heat', 'big_job'];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const hoursMins = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`);
const callerName = (r: InboxRow) => r.name ?? (r.phoneKind === 'withheld' ? 'Number withheld' : r.outcode ? `Caller in ${r.outcode}` : 'Caller');
const listName = (l: ListSummary) => l.title || 'Contract list';
const visits = (l: ListSummary) => `${l.done} done${l.noAccess ? ` · ${l.noAccess} no access` : ''}`;

/** A gas smell goes above everything else on the screen: one red row, however many there are. */
function GasRow({ gas }: { gas: InboxRow[] }) {
  if (!gas.length) return null;
  const one = gas.length === 1;
  return (
    <Link href={one ? `/inbox/${gas[0].id}` : '/inbox'} data-testid="today-gas" className="mx-4 mt-3 flex min-h-[56px] items-center gap-3 rounded-[12px] bg-alarm px-4 py-2 text-white active:opacity-80">
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] leading-snug font-semibold">⚠ {one ? 'Gas smell' : `${gas.length} gas smells`} – call first</span>
        <span className="block truncate text-[15px] leading-snug">{one ? `${callerName(gas[0])} · ${whenLabel(gas[0].createdAt)}` : gas.map(callerName).join(', ')}</span>
      </span>
      <span aria-hidden className="shrink-0 text-[20px] leading-none">›</span>
    </Link>
  );
}

const card = 'mx-4 mt-4 divide-y divide-hairline overflow-hidden rounded-[12px] bg-white';
const small = 'text-[13px] font-semibold tracking-[0.04em] text-dim uppercase';

/** Another of today's lists, as a row at the foot of the one he's on. */
function ListRow({ l }: { l: ListSummary }) {
  return <Row href={`/inbox/route/${l.id}`} testId="today-other-list" title={l.title ? `Also today: ${l.title}` : 'Another list today'} value={l.left ? `${l.left} of ${l.total} to go` : 'Done ✓'} tone={l.left ? 'normal' : 'go'} />;
}

/** The contractor's list: paste one, the next stop, or done with what it earned. The biggest thing on the screen. */
function ContractBlock({ c, tally }: { c: ContractToday; tally: boolean }) {
  if (c.state === 'none') return (
    <section className={card} aria-labelledby="contract" data-testid="today-list" data-state="none">
      <div className="p-4">
      <h2 id="contract" className="font-cond text-[26px] leading-tight font-bold">Contract list</h2>
      <p className="mt-1 text-[17px] text-dim">Paste the addresses you were sent and get them in the best order.</p>
      <Link href={NEW_LIST} className={`${primaryBtn} mt-3 min-h-[64px] text-[20px]`}>Paste today’s list</Link>
      </div>
    </section>
  );

  if (c.state === 'finished') {
    const sum = (k: 'done' | 'noAccess' | 'earnedPence') => c.lists.reduce((n, l) => n + (l[k] ?? 0), 0);
    const one = c.lists.length === 1;
    const earned = sum('earnedPence');
    const hrefOf = (l: ListSummary) => `/inbox/route/${l.id}${tally ? '/tally' : ''}`;
    return (
      <>
        <section className={card} aria-labelledby="contract" data-testid="today-list" data-state="finished">
          <div className="p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="contract" className="font-cond text-[30px] leading-tight font-bold text-go">{one ? 'List done ✓' : 'All lists done ✓'}</h2>
            {earned > 0 && <p className="text-[15px] text-dim"><b className="font-cond text-[26px] text-go" data-testid="today-earned">{money(earned)}</b> earned</p>}
          </div>
          <p className="mt-0.5 text-[15px] text-dim">{one && c.lists[0].title ? `${c.lists[0].title} · ` : ''}{visits({ ...c.lists[0], done: sum('done'), noAccess: sum('noAccess') })}</p>
          {one && <Link href={hrefOf(c.lists[0])} className={`${primaryBtn} mt-3`} data-testid="today-tally">{tally ? 'See the tally' : 'See the list'}</Link>}
          </div>
          {!one && c.lists.map((l) => <Row key={l.id} href={hrefOf(l)} testId="today-tally" title={listName(l)} sub={visits(l)} value={l.earnedPence ? money(l.earnedPence) : undefined} />)}
        </section>
        <p className="mx-4 px-4"><Link href={NEW_LIST} className={`${plainBtn} -ml-1`}>Paste another list</Link></p>
      </>
    );
  }

  const seen = c.done + c.noAccess;
  // One line on a phone: while the clock to 1pm is showing, the no-access count waits (it's on the list itself).
  const progress = [`${c.done} of ${c.total} done`, c.minutesToOne === null && c.noAccess && `${c.noAccess} no access`, c.amLeft && `${plural(c.amLeft, 'AM')} left`].filter(Boolean).join(' · ');
  return (
    <section className={card} aria-labelledby="contract" data-testid="today-list" data-state="going">
      <div className="p-4">
        <div className="flex items-center gap-2">
          <h2 id="contract" className={small}>{seen ? 'Next stop' : 'First stop'}{c.driveMinutes !== null && ` · ${c.driveMinutes} min drive`}</h2>
          <span className={`rounded px-1.5 py-0.5 text-[13px] font-bold ${SLOT_BADGE[c.slot]}`}>{SLOT_WORD[c.slot]}</span>
        </div>
        <p className="mt-1 font-cond text-[30px] leading-tight font-bold" data-testid="today-next">{c.address}</p>
        <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-enamel"><div className="h-full rounded-full bg-go" style={{ width: `${Math.round((seen / c.total) * 100)}%` }} /></div>
        <p className="mt-1.5 text-[15px] text-dim" data-testid="today-progress">{progress}{c.minutesToOne !== null && <> · <b className="whitespace-nowrap text-van">{hoursMins(c.minutesToOne)} to 1pm</b></>}</p>
        <div className="mt-3 grid grid-cols-[3fr_2fr] gap-2">
          <Link href={`/inbox/route/${c.id}`} className={primaryBtn}>Open next stop</Link>
          <a href={directionsLink(c.address)} target="_blank" rel="noreferrer" className={secondaryBtn}>Directions</a>
        </div>
      </div>
      <OtherLists lists={c.others} />
    </section>
  );
}

/** Open lists each get a row; two or more finished ones share one, so they don't push his customers off the screen. */
function OtherLists({ lists }: { lists: ListSummary[] }) {
  const done = lists.filter((l) => !l.left);
  return (
    <>
      {lists.filter((l) => l.left || done.length < 2).map((l) => <ListRow key={l.id} l={l} />)}
      {done.length > 1 && <Row href="/inbox/route" testId="today-other-lists-done" title={`${done.length} other lists today`} value="Done ✓" tone="go" />}
    </>
  );
}

function CallerRow({ r }: { r: TodayCaller }) {
  const flags = r.flags.filter((f) => CALLER_FLAGS.includes(f));
  return (
    <Link href={`/inbox/${r.id}`} data-testid="today-caller" className="block min-h-[52px] px-4 py-2 active:bg-enamel">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[17px] leading-snug font-semibold">{callerName(r)}</span>
        <span className="shrink-0 text-[13px] text-dim">{whenLabel(r.createdAt)}</span>
      </span>
      <span className="block truncate text-[15px] leading-snug text-dim">{r.summary ?? r.jobLabel}</span>
      {(flags.length > 0 || r.textedBack) && (
        <span className="mt-0.5 flex items-center gap-2 text-[13px]">
          <FlagBadges flags={flags} />
          {r.textedBack && <span className="font-semibold text-go">Texted back ✓</span>}
        </span>
      )}
    </Link>
  );
}

/** His own, better-paid customers: how many are waiting and the first few to ring. */
function Callers({ v }: { v: TodayView }) {
  const { total, rows } = v.callers;
  // Everyone waiting has a gas smell: the red row on top already says so.
  if (!rows.length && v.gas.length) return null;
  return (
    <Group title={v.one ? `To ring back${total ? ` · ${total}` : ''}` : `Your own customers${total ? ` · ${total} to call back` : ''}`} testId="today-callers">
      {total === 0 && <StaticRow title="All caught up – kettle on." sub="Nobody waiting for a call back." />}
      {rows.map((r) => <CallerRow key={r.id} r={r} />)}
      {total > rows.length && <Link href="/inbox?all=1" data-testid="today-see-all" className="flex min-h-12 items-center justify-center text-[17px] font-semibold text-cold-ink active:bg-enamel">See all {total}</Link>}
    </Group>
  );
}

/** oneDay: the next job, whoever it's for – a contract address or his own customer – with the day's progress. */
function NextJob({ one, tally }: { one: OneDayView; tally: boolean }) {
  const { next, counts } = one;
  const addJob = `/inbox/jobs/day/${one.date}/add`;
  if (!counts.total) return (
    <section className={card} aria-labelledby="next" data-testid="today-next-job" data-state="none">
      <div className="p-4">
        <h2 id="next" className="font-cond text-[26px] leading-tight font-bold">Nothing on today yet</h2>
        <p className="mt-1 text-[17px] text-dim">Book a job, or paste the list your contractor sent and get it in the best order.</p>
        <Link href={addJob} className={`${primaryBtn} mt-3`}>+ Add a job</Link>
        <Link href={NEW_LIST} className={`${plainBtn} mt-1`} data-testid="paste-list">Paste a contractor’s list</Link>
      </div>
    </section>
  );
  const earned = one.contracts.reduce((n, c) => n + (c.earnedPence ?? 0), 0);
  if (!next) return (
    <section className={card} aria-labelledby="next" data-testid="today-next-job" data-state="finished">
      <div className="p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="next" className="font-cond text-[30px] leading-tight font-bold text-go">Day done ✓</h2>
          {earned > 0 && <p className="text-[15px] text-dim"><b className="font-cond text-[26px] text-go" data-testid="today-earned">{money(earned)}</b> earned</p>}
        </div>
        <p className="mt-0.5 text-[15px] text-dim">{counts.done} done{counts.noAccess ? ` · ${counts.noAccess} no access` : ''}</p>
      </div>
      {one.contracts.map((c) => <Row key={c.id} href={`/inbox/route/${c.id}${tally ? '/tally' : ''}`} testId="today-tally" title={`${c.name} – copy for the portal`} sub={`${c.done} of ${c.total} done`} value={c.earnedPence ? money(c.earnedPence) : undefined} />)}
    </section>
  );
  const seen = counts.done + counts.noAccess;
  const progress = [`${seen} of ${counts.total} done`, one.amLeft && `${plural(one.amLeft, 'AM')} left`].filter(Boolean).join(' · ');
  return (
    <section className={card} aria-labelledby="next" data-testid="today-next-job" data-state="going" data-kind={next.kind}>
      <div className="p-4">
        <div className="flex items-center gap-2">
          <h2 id="next" className={small}>{seen ? 'Next job' : 'First job'}{next.driveMinutes !== null && ` · ${next.driveMinutes} min drive`}</h2>
          {next.slot && next.slot !== 'any' && <span className={`rounded px-1.5 py-0.5 text-[13px] font-bold ${SLOT_BADGE[next.slot]}`}>{SLOT_WORD[next.slot]}</span>}
          <JobTag tag={next.tag} testId="today-next-tag" />
        </div>
        <p className="mt-1 font-cond text-[30px] leading-tight font-bold" data-testid="today-next">{next.kind === 'contract' ? next.address : next.title}</p>
        <p className="text-[15px] text-dim">{next.sub}</p>
        <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-enamel"><div className="h-full rounded-full bg-go" style={{ width: `${Math.round((seen / counts.total) * 100)}%` }} /></div>
        <p className="mt-1.5 text-[15px] text-dim" data-testid="today-progress">{progress}{one.minutesToOne !== null && one.amLeft > 0 && <> · <b className="whitespace-nowrap text-van">{hoursMins(one.minutesToOne)} to 1pm</b></>}</p>
        <div className="mt-3 grid grid-cols-[3fr_2fr] gap-2">
          <Link href={next.href} className={primaryBtn} data-testid="open-next">Open the job</Link>
          <a href={next.directionsUrl} target="_blank" rel="noreferrer" className={secondaryBtn}>Directions</a>
        </div>
      </div>
    </section>
  );
}

/** Assumed: Today lists the next few jobs after the one on top; the whole day is a tap away. */
const COMING_SHOWN = 4;

/** oneDay: the rest of today's jobs, own and contract together, in order. */
function DayJobs({ one }: { one: OneDayView }) {
  const left = one.jobs.filter((j) => !j.done && !j.noAccess && j.key !== one.next?.key);
  if (!one.next) return null;
  return (
    <Group title={left.length ? `Then · ${left.length}` : undefined} testId="today-day-jobs">
      {left.length > 0 && <ol className="divide-y divide-steel/70">{left.slice(0, COMING_SHOWN).map((j) => <DayJobRow key={j.key} j={j} directions={false} />)}</ol>}
      <Row href={`/inbox/jobs/day/${one.date}`} testId="today-whole-day" title={`All ${one.counts.total} of today’s jobs`} sub="In order, with the map" />
      <div className="flex flex-wrap gap-x-4 px-4 py-1">
        <Link href={`/inbox/jobs/day/${one.date}/add`} className={plainBtn}>+ Add a job</Link>
        <Link href={NEW_LIST} className={plainBtn} data-testid="paste-list">Paste a contractor’s list</Link>
      </div>
    </Group>
  );
}

function Jobs({ jobs }: { jobs: NonNullable<TodayView['jobs']> }) {
  const { count, next, day } = jobs;
  return (
    <Group testId="today-jobs">
      <Row href={`/inbox/jobs/day/${day}`} title={`${plural(count, 'job')} booked today`}
        sub={next ? `${count === 1 ? '' : 'Next: '}${next.when} · ${[next.name, next.area].filter(Boolean).join(', ')}` : 'See the day in your diary'} />
    </Group>
  );
}

/** The first screen: a gas smell if there is one, the contractor's list, the private callers waiting, then his own booked jobs. */
export default async function TodayPage() {
  const eng = await requireEngineer();
  if (!todayHomeOn(eng)) redirect('/inbox');
  const db = await getDb();
  const now = systemClock.now();
  const v = await todayView(db, getProviders(db), eng, systemClock);
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-24">
      <AppHeader title="Today" sub={date} right={<StatusBar eng={eng} now={now} variant="compact" />} />
      <GasRow gas={v.gas} />
      {v.one ? (
        <>
          <NextJob one={v.one} tally={isFeatureOn(eng, 'dayTally')} />
          <DayJobs one={v.one} />
          <Callers v={v} />
        </>
      ) : (
        <>
          {v.contract && <ContractBlock c={v.contract} tally={isFeatureOn(eng, 'dayTally')} />}
          <Callers v={v} />
          {v.jobs && <Jobs jobs={v.jobs} />}
        </>
      )}
      <AppTabs eng={eng} active="today" newCount={v.callers.newCount} />
    </main>
  );
}
