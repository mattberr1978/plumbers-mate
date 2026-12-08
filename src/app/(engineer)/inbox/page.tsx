import Link from 'next/link';
import { getDb } from '@/db/client';
import { systemClock, thisWeekStart } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { missedCallStats } from '@/server/metrics';
import { seenBeforeNote } from '@/domain/repeat';
import { listInbox, markSeen, type InboxRow } from '@/server/inbox';
import { groupInbox } from '@/domain/inbox-groups';
import { requireEngineer } from '@/server/session';
import { FlagBadges, PIPE_BG, TravelMinutes, pipeTone, whenLabel } from '@/components/inbox/bits';
import { logoutAction } from '../login/actions';
import StatusBar from '@/components/inbox/status-bar';
import { AppTabs, layoutOn } from '@/components/inbox/tabs';
import { NewJobButton } from '@/components/inbox/new-job-button';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return { title: 'Inbox', manifest: '/manifest.webmanifest' };
}

const ROW_FLAGS = ['gas_smell', 'vulnerable', 'no_heat', 'big_job'];

/** One enquiry in the list: pipe colour, name, what they said, flags, area, when, and how far away. */
function InboxRowItem({ r }: { r: InboxRow }) {
  const flags = r.flags.filter((f) => ROW_FLAGS.includes(f));
  return (
    <li className="border-b border-steel">
      <Link href={`/inbox/${r.id}`} className="grid min-h-[86px] grid-cols-[12px_1fr_auto] active:bg-enamel">
        <span aria-hidden className={PIPE_BG[pipeTone(r.flags, r.urgency)]} />
        <span className="min-w-0 py-3 pr-2.5 pl-3.5">
          <span className="flex items-center gap-2 font-cond text-[23px] leading-[1.05] font-bold">
            {r.isNew && <span className="size-[9px] shrink-0 rounded-full bg-cold" aria-label="New" />}
            <span className="truncate">{r.name ?? (r.phoneKind === 'withheld' ? 'Number withheld' : r.jobLabel)}</span>
          </span>
          <span className="mt-[3px] block truncate text-base leading-snug text-van-2">{r.summary ?? (r.name ? r.jobLabel : 'Listen to the message')}</span>
          {r.fault && <span className="mt-1 block truncate text-sm font-bold text-van" data-testid="fault-line">{r.fault}</span>}
          {r.seenBefore && <span className="mt-1 block truncate text-sm font-bold text-ochre-ink" data-testid="seen-before">{seenBeforeNote(r.seenBefore)}</span>}
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-dim">
            <FlagBadges flags={flags} />
            {r.outcode && <span>{r.outcode}{r.areaName ? ` ${r.areaName}` : ''}</span>}
            <span>{whenLabel(r.createdAt)}</span>
          </span>
        </span>
        <span className="flex items-center py-3 pr-4 pl-1.5">
          {r.travelMinutes !== null || r.band === 'outside' ? <TravelMinutes band={r.band} minutes={r.travelMinutes} /> : null}
        </span>
      </Link>
    </li>
  );
}

/** N2: how many To call back rows show before "Show all". */
const FIRST_FEW = 5;

type Week = Awaited<ReturnType<typeof missedCallStats>>;

function WeekCard({ week }: { week: Week }) {
  return (
    <section className="border-b border-steel bg-enamel px-[18px] py-3" data-testid="week-card" aria-label="This week">
      <h2 className="font-cond text-lg font-bold">This week</h2>
      {week.missed === 0 ? (
        <p className="text-base text-van-2">No missed calls yet this week.</p>
      ) : (
        <p className="text-base text-van-2">
          <b>{week.missed}</b> {week.missed === 1 ? 'call' : 'calls'} you couldn’t answer · <b>{week.textedBack}</b> got your text back · <b>{week.enquiries}</b> became {week.enquiries === 1 ? 'an enquiry' : 'enquiries'}
          {week.newBoilers > 0 && <> · <b>{week.newBoilers}</b> new {week.newBoilers === 1 ? 'boiler' : 'boilers'}</>}
          {week.avgCallbackMinutes !== null && <> · called back in <b>{week.avgCallbackMinutes} min</b> on average</>}
        </p>
      )}
    </section>
  );
}

/** N2: the Inbox grouped by what to do first, with the answerphone switch in the header and + New job by the thumb. */
function GroupedInbox({ eng, rows, week, newCount, all }: { eng: Awaited<ReturnType<typeof requireEngineer>>; rows: InboxRow[]; week: Week | null; newCount: number; all: boolean }) {
  const groups = groupInbox(rows);
  const toCall = rows.filter((r) => !r.waiting).length;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-44">
      <header className="flex items-center justify-between gap-3 bg-van px-[18px] pt-3 pb-4 text-white">
        <div className="min-w-0">
          <h1 className="truncate font-cond text-[30px] leading-tight font-bold tracking-[0.01em]">{eng.businessName}</h1>
          <p className="mt-0.5 text-base text-van-mute" data-testid="to-call-back"><b className="text-white">{toCall} to call back</b>{newCount > 0 && <span>, {newCount} new</span>}</p>
        </div>
        <StatusBar eng={eng} now={new Date()} variant="compact" />
      </header>
      {week && <WeekCard week={week} />}
      {rows.length === 0 ? (
        <div className="px-8 py-12 text-center" data-testid="inbox-empty">
          <p className="font-cond text-[26px] leading-tight font-bold">All caught up – nothing to call back.</p>
          <p className="mt-1 text-lg text-dim">Kettle on.</p>
          <div className="mt-5"><NewJobButton from="inbox" /></div>
        </div>
      ) : (
        <div data-testid="inbox-list">
          {groups.map((grp) => {
            const cut = grp.key === 'callBack' && !all && grp.items.length > FIRST_FEW;
            const shown = cut ? grp.items.slice(0, FIRST_FEW) : grp.items;
            return (
              <section key={grp.key} aria-labelledby={`group-${grp.key}`} data-testid={`group-${grp.key}`}>
                <h2 id={`group-${grp.key}`} className={`px-[18px] pt-4 pb-1.5 font-cond text-[17px] font-bold tracking-[0.06em] uppercase ${grp.key === 'urgent' ? 'text-alarm' : 'text-van-2'}`}>
                  {grp.title} <span className="text-dim">· {grp.items.length}</span>
                </h2>
                <ul className="bg-white">{shown.map((r) => <InboxRowItem key={r.id} r={r} />)}</ul>
                {cut && (
                  <Link href="/inbox?all=1" scroll={false} className="flex min-h-12 items-center justify-center border-b border-steel bg-white font-bold text-van underline underline-offset-[3px]" data-testid="show-all">
                    Show all ({grp.items.length})
                  </Link>
                )}
              </section>
            );
          })}
        </div>
      )}
      {rows.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(max(env(safe-area-inset-bottom),12px)+68px)] z-30">
          <div className="mx-auto flex max-w-lg justify-end px-4">
            <Link href="/inbox/jobs/new?from=inbox" aria-label="New job" className="pointer-events-auto flex size-16 items-center justify-center rounded-full bg-accent font-cond text-[34px] leading-none font-bold text-van shadow-lg" data-testid="new-job">+</Link>
          </div>
        </div>
      )}
      <AppTabs eng={eng} active="inbox" newCount={newCount} />
    </main>
  );
}

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const eng = await requireEngineer();
  const db = await getDb();
  const five = layoutOn(eng);
  const rows = await listInbox(db, eng.id, systemClock, { withWaiting: five });
  await markSeen(db, eng.id, systemClock);
  const week = isFeatureOn(eng, 'weeklyReport') ? await missedCallStats(db, eng.id, thisWeekStart(new Date()), new Date()) : null;
  const newCount = rows.filter((r) => r.isNew && !r.waiting).length;
  if (five) return <GroupedInbox eng={eng} rows={rows} week={week} newCount={newCount} all={(await searchParams).all === '1'} />;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <header className="bg-van px-[18px] pt-3 pb-4 text-white">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="truncate font-cond text-[30px] leading-tight font-bold tracking-[0.01em]">{eng.businessName}</h1>
          <div className="flex shrink-0 items-center gap-3">
            <NewJobButton from="inbox" />
            <form action={logoutAction}><button className="min-h-8 text-[15px] text-van-mute underline underline-offset-[3px]">Log out</button></form>
          </div>
        </div>
        <p className="mt-0.5 text-base text-van-mute">
          <b className="text-white">{rows.length} to call back</b>{newCount > 0 && <span>, {newCount} new</span>}
        </p>
        <StatusBar eng={eng} now={new Date()} />
      </header>
      {week && <WeekCard week={week} />}
      {rows.length === 0 ? (
        <p className="px-8 py-12 text-center text-lg text-dim">All caught up. New enquiries will appear here.</p>
      ) : (
        <ul className="bg-white" data-testid="inbox-list">
          {rows.map((r) => <InboxRowItem key={r.id} r={r} />)}
        </ul>
      )}
      <AppTabs eng={eng} active="inbox" newCount={newCount} />
    </main>
  );
}
