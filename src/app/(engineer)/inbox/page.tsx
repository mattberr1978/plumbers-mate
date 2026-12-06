import Link from 'next/link';
import { getDb } from '@/db/client';
import { systemClock, thisWeekStart } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { missedCallStats } from '@/server/metrics';
import { seenBeforeNote } from '@/domain/repeat';
import { listInbox, markSeen } from '@/server/inbox';
import { requireEngineer } from '@/server/session';
import { FlagBadges, PIPE_BG, TravelMinutes, pipeTone, whenLabel } from '@/components/inbox/bits';
import { logoutAction } from '../login/actions';
import StatusBar from '@/components/inbox/status-bar';
import { AppTabs } from '@/components/inbox/tabs';
import { NewJobButton } from '@/components/inbox/new-job-button';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return { title: 'Inbox', manifest: '/manifest.webmanifest' };
}

const ROW_FLAGS = ['gas_smell', 'vulnerable', 'no_heat', 'big_job'];


export default async function InboxPage() {
  const eng = await requireEngineer();
  const db = await getDb();
  const rows = await listInbox(db, eng.id, systemClock);
  await markSeen(db, eng.id, systemClock);
  const week = isFeatureOn(eng, 'weeklyReport') ? await missedCallStats(db, eng.id, thisWeekStart(new Date()), new Date()) : null;
  const newCount = rows.filter((r) => r.isNew).length;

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
      {week && (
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
      )}
      {rows.length === 0 ? (
        <p className="px-8 py-12 text-center text-lg text-dim">All caught up. New enquiries will appear here.</p>
      ) : (
        <ul className="bg-white" data-testid="inbox-list">
          {rows.map((r) => {
            const flags = r.flags.filter((f) => ROW_FLAGS.includes(f));
            return (
              <li key={r.id} className="border-b border-steel">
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
          })}
        </ul>
      )}
      <AppTabs eng={eng} active="inbox" newCount={newCount} />
    </main>
  );
}
