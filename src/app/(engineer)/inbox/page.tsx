import Link from 'next/link';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { listInbox, markSeen } from '@/server/inbox';
import { requireEngineer } from '@/server/session';
import { FlagBadges, TravelPill, URGENCY_BORDER, whenLabel } from '@/components/inbox/bits';
import { logoutAction } from '../login/actions';
import StatusBar from '@/components/inbox/status-bar';
import { isFeatureOn } from '@/server/features';
import { InboxTabs } from '@/components/inbox/tabs';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return { title: 'Inbox', manifest: '/manifest.webmanifest' };
}

export default async function InboxPage() {
  const eng = await requireEngineer();
  const db = await getDb();
  const rows = await listInbox(db, eng.id, systemClock);
  await markSeen(db, eng.id, systemClock);
  const newCount = rows.filter((r) => r.isNew).length;

  return (
    <main className="mx-auto min-h-dvh max-w-lg bg-slate-50">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-slate-900 px-4 py-3 text-white">
        <div>
          <h1 className="text-lg font-bold">{eng.businessName}</h1>
          <p className="text-sm text-slate-300">{rows.length} to call back{newCount ? ` · ${newCount} new` : ''}</p>
        </div>
        <div className="flex items-center gap-4">
          {isFeatureOn(eng, 'feedback') && <Link href="/inbox/feedback" className="text-sm font-semibold text-white underline">Ideas</Link>}
          <form action={logoutAction}><button className="text-sm text-slate-300 underline">Log out</button></form>
        </div>
      </header>
      {isFeatureOn(eng, 'bookIt') && <InboxTabs active="inbox" />}
      <StatusBar eng={eng} now={new Date()} />
      {rows.length === 0 ? (
        <p className="p-8 text-center text-slate-500">All caught up. New enquiries will appear here.</p>
      ) : (
        <ul className="divide-y divide-slate-200" data-testid="inbox-list">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/inbox/${r.id}`} className={`flex min-h-16 items-center gap-3 border-l-4 bg-white px-4 py-3 active:bg-slate-100 ${URGENCY_BORDER[r.urgency]}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {r.isNew && <span className="size-2.5 shrink-0 rounded-full bg-blue-600" aria-label="New" />}
                    <span className="truncate font-semibold">{r.name ?? (r.phoneKind === 'withheld' ? 'Number withheld' : r.jobLabel)}</span>
                  </div>
                  <div className="truncate text-sm text-slate-700">{r.summary ?? (r.name ? r.jobLabel : 'Listen to the message')}</div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    {r.outcode && <span>{r.outcode}{r.areaName ? ` ${r.areaName}` : ''}</span>}
                    <span>{whenLabel(r.createdAt)}</span>
                    <FlagBadges flags={r.flags.filter((f) => f === 'gas_smell' || f === 'big_job' || f === 'vulnerable')} />
                  </div>
                </div>
                {r.travelMinutes !== null && <TravelPill band={r.band} minutes={r.travelMinutes} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
