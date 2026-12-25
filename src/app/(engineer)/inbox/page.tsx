import Link from 'next/link';
import { getDb } from '@/db/client';
import { systemClock, thisWeekStart } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { missedCallStats } from '@/server/metrics';
import { seenBeforeNote } from '@/domain/repeat';
import { listInbox, markSeen, type InboxRow } from '@/server/inbox';
import { todayHomeOn } from '@/server/today';
import { groupInbox } from '@/domain/inbox-groups';
import { getSessionEngineer, requireEngineer } from '@/server/session';
import { FlagBadges, PIPE_BG, TravelMinutes, pipeTone, whenLabel } from '@/components/inbox/bits';
import { logoutAction } from '../login/actions';
import StatusBar from '@/components/inbox/status-bar';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { FoldRow, Group } from '@/components/ui/grouped';
import { NewJobButton } from '@/components/inbox/new-job-button';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const eng = await getSessionEngineer();
  return { title: eng && todayHomeOn(eng) ? 'Callers' : 'Inbox', manifest: '/manifest.webmanifest' };
}

const ROW_FLAGS = ['gas_smell', 'vulnerable', 'no_heat', 'big_job'];

/** One enquiry in the list: pipe colour, name, what they said, flags, area, when, and how far away. */
function InboxRowItem({ r }: { r: InboxRow }) {
  const flags = r.flags.filter((f) => ROW_FLAGS.includes(f));
  return (
    <li className="border-b border-steel">
      <Link href={`/inbox/${r.id}`} className="grid min-h-[64px] grid-cols-[12px_1fr] active:bg-enamel">
        <span aria-hidden className={PIPE_BG[pipeTone(r.flags, r.urgency)]} />
        <span className="min-w-0 py-2 pr-4 pl-3.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2 font-cond text-[22px] leading-[1.1] font-bold">
              {r.isNew && <span className="size-[9px] shrink-0 rounded-full bg-cold" aria-label="New" />}
              <span className="truncate">{r.name ?? (r.phoneKind === 'withheld' ? 'Number withheld' : r.jobLabel)}</span>
            </span>
            {r.travelMinutes !== null || r.band === 'outside' ? <TravelMinutes band={r.band} minutes={r.travelMinutes} compact /> : null}
          </span>
          <span className="block truncate text-[15px] leading-snug text-van-2">{r.summary ?? (r.name ? r.jobLabel : 'Listen to the message')}</span>
          {r.fault && <span className="block truncate text-sm font-bold text-van" data-testid="fault-line">{r.fault}</span>}
          {r.seenBefore && <span className="block truncate text-sm font-bold text-ochre-ink" data-testid="seen-before">{seenBeforeNote(r.seenBefore)}</span>}
          <span className="mt-0.5 flex items-center gap-x-2.5 overflow-hidden text-[13px] whitespace-nowrap text-dim">
            <FlagBadges flags={flags} />
            {r.whatsapp && <span className="shrink-0 font-semibold text-van" data-testid="whatsapp-label">WhatsApp</span>}
            {r.outcode && <span className="truncate">{r.outcode}{r.areaName ? ` ${r.areaName}` : ''}</span>}
            <span className="shrink-0">{whenLabel(r.createdAt)}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** N2: how many To call back rows show before "Show all" (4 keeps the Inbox to about two phone screens). */
const FIRST_FEW = 4;

type Week = Awaited<ReturnType<typeof missedCallStats>>;

function WeekCard({ week }: { week: Week }) {
  // U3: nothing to say yet → say nothing.
  if (week.missed === 0) return null;
  return (
    <section className="border-b border-steel bg-enamel px-[18px] py-3" data-testid="week-card" aria-label="This week">
      <h2 className="font-cond text-lg font-bold">This week</h2>
      <p className="text-base text-van-2">
        <b>{week.missed}</b> {week.missed === 1 ? 'call' : 'calls'} you couldn’t answer · <b>{week.textedBack}</b> got your text back · <b>{week.enquiries}</b> became {week.enquiries === 1 ? 'an enquiry' : 'enquiries'}
        {week.newBoilers > 0 && <> · <b>{week.newBoilers}</b> new {week.newBoilers === 1 ? 'boiler' : 'boilers'}</>}
        {week.avgCallbackMinutes !== null && <> · called back in <b>{week.avgCallbackMinutes} min</b> on average</>}
      </p>
    </section>
  );
}

/** AP3: one row in a group – the coloured pipe on the left, then the same lines as the old card in the Run 9 row type. */
function GroupRow({ r }: { r: InboxRow }) {
  const flags = r.flags.filter((f) => ROW_FLAGS.includes(f));
  return (
    <li>
      <Link href={`/inbox/${r.id}`} className="grid min-h-[52px] grid-cols-[6px_1fr] active:bg-enamel">
        <span aria-hidden className={PIPE_BG[pipeTone(r.flags, r.urgency)]} />
        <span className="min-w-0 py-1.5 pr-4 pl-2.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2 text-[17px] leading-snug font-semibold">
              {r.isNew && <span className="size-2 shrink-0 rounded-full bg-cold" aria-label="New" />}
              <span className="truncate">{r.name ?? (r.phoneKind === 'withheld' ? 'Number withheld' : r.jobLabel)}</span>
            </span>
            {r.travelMinutes !== null || r.band === 'outside' ? <TravelMinutes band={r.band} minutes={r.travelMinutes} compact /> : null}
          </span>
          <span className="block truncate text-[15px] leading-snug text-dim">{r.summary ?? (r.name ? r.jobLabel : 'Listen to the message')}</span>
          {/* The fault code and "seen before" share one line, so no row grows past four lines. */}
          {(r.fault || r.seenBefore) && (
            <span className="block truncate text-[13px] font-semibold">
              {r.fault && <span className="text-van" data-testid="fault-line">{r.fault}</span>}
              {r.fault && r.seenBefore && <span className="text-dim"> · </span>}
              {r.seenBefore && <span className="text-ochre-ink" data-testid="seen-before">{seenBeforeNote(r.seenBefore)}</span>}
            </span>
          )}
          <span className="mt-0.5 flex items-center gap-x-2 overflow-hidden text-[13px] whitespace-nowrap text-dim">
            <FlagBadges flags={flags} />
            {r.whatsapp && <span className="shrink-0 font-semibold text-van" data-testid="whatsapp-label">WhatsApp</span>}
            {r.outcode && <span className="truncate">{r.outcode}{r.areaName ? ` ${r.areaName}` : ''}</span>}
            <span className="shrink-0">{whenLabel(r.createdAt)}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** AP3: the Inbox as Run 9 groups – Urgent · Big jobs · To call back · Waiting on them – each heading with its count. */
function GroupedInbox({ eng, rows, week, newCount, all }: { eng: Awaited<ReturnType<typeof requireEngineer>>; rows: InboxRow[]; week: Week | null; newCount: number; all: boolean }) {
  const groups = groupInbox(rows);
  const toCall = rows.filter((r) => !r.waiting).length;
  // Group headings stick while you scroll their rows: Group has no sticky option yet, so its heading box is unwrapped here
  // (display: contents) and the heading itself sticks inside its group.
  const stick = '[&>section]:mt-2 [&>section>div:first-child]:contents [&_h2]:sticky [&_h2]:top-0 [&_h2]:z-10 [&_h2]:-mx-4 [&_h2]:block [&_h2]:bg-cream [&_h2]:px-8 [&_h2]:pt-1 [&_h2]:pb-1.5 [&>[data-testid=group-urgent]_h2]:text-alarm';
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={todayHomeOn(eng) ? 'Callers' : eng.businessName}
        sub={<p data-testid="to-call-back"><b>{toCall} to call back</b>{newCount > 0 && <span>, {newCount} new</span>}</p>}
        right={<div className="flex shrink-0 flex-col items-end gap-2"><NewJobButton from="inbox" /><StatusBar eng={eng} now={new Date()} variant="compact" /></div>} />
      {week && <WeekCard week={week} />}
      {rows.length === 0 ? (
        <div className="px-8 py-12 text-center" data-testid="inbox-empty">
          <p className="text-[22px] leading-tight font-semibold">All caught up – nothing to call back.</p>
          <p className="mt-1 text-[17px] text-dim">Kettle on.</p>
        </div>
      ) : (
        <div data-testid="inbox-list" className={`pb-2 ${stick}`}>
          {groups.map((grp) => {
            const cut = grp.key === 'callBack' && !all && grp.items.length > FIRST_FEW;
            const shown = cut ? grp.items.slice(0, FIRST_FEW) : grp.items;
            const title = `${grp.title} · ${grp.items.length}`;
            // Waiting on them: nothing to do until they come back, so it stays folded (open it to check on someone).
            if (grp.key === 'waiting') return (
              <Group key={grp.key} title={title} testId={`group-${grp.key}`}>
                <FoldRow title="Show" testId="waiting-fold" count={grp.items.length}>
                  <ul className="divide-y divide-steel/70">{grp.items.map((r) => <GroupRow key={r.id} r={r} />)}</ul>
                </FoldRow>
              </Group>
            );
            return (
              <Group key={grp.key} title={title} testId={`group-${grp.key}`}>
                <ul className="divide-y divide-steel/70">{shown.map((r) => <GroupRow key={r.id} r={r} />)}</ul>
                {cut && (
                  <Link href="/inbox?all=1" scroll={false} className="flex min-h-11 items-center justify-center text-[17px] font-semibold text-cold-ink" data-testid="show-all">
                    Show all ({grp.items.length})
                  </Link>
                )}
              </Group>
            );
          })}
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
      <header className="px-4 pt-5 pb-2 text-van">
        <div className="flex items-center justify-between gap-3">
          <h1 className="truncate font-cond text-[32px] leading-tight font-bold tracking-[0.01em]">{eng.businessName}</h1>
          <div className="flex shrink-0 items-center gap-3">
            <NewJobButton from="inbox" />
            <form action={logoutAction}><button className="min-h-11 text-[15px] text-cold-ink">Log out</button></form>
          </div>
        </div>
        <p className="text-[15px] text-dim">
          <b className="text-van">{rows.length} to call back</b>{newCount > 0 && <span>, {newCount} new</span>}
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
