import Link from 'next/link';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { listInbox, markSeen } from '@/server/inbox';
import { requireEngineer } from '@/server/session';
import { FlagBadges, TravelPill, URGENCY_BORDER, whenLabel } from '@/components/inbox/bits';
import { logoutAction } from '../login/actions';
import StatusBar from '@/components/inbox/status-bar';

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
          <p className="text-sm text-slate-300">{rows.length} open{newCount ? ` · ${newCount} new` : ''}</p>
        </div>
        <form action={logoutAction}><button className="text-sm text-slate-300 underline">Log out</button></form>
      </header>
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
                    {r.isNew && <span className="rounded bg-blue-600 px-1.5 text-xs font-bold text-white">NEW</span>}
                    <span className="truncate font-semibold">{r.jobLabel}</span>
                  </div>
                  <div className="truncate text-sm text-slate-700">
                    <span className="font-semibold text-slate-900">{r.name ?? (r.phoneKind === 'withheld' ? 'Withheld number' : 'No name')}</span> · {r.outcode ? `${r.outcode}${r.areaName ? ` ${r.areaName}` : ''}` : 'Postcode ?'}
                  </div>
                  {r.summary && <div className="truncate text-sm text-slate-600">{r.summary}</div>}
                  <FlagBadges flags={r.flags} />
                  <div className="text-xs text-slate-500">
                    {whenLabel(r.createdAt)}
                    {r.hasRecording && ' · 🎙'}
                    {r.photoCount > 0 && ` · 📷 ${r.photoCount}`}
                    {r.postcodeMissing && ' · needs postcode'}
                  </div>
                </div>
                <TravelPill band={r.band} minutes={r.travelMinutes} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
