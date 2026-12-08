import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getEnquiry } from '@/server/enquiries';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { NOT_TEXTED, type NotTexted } from '@/server/guests';
import { AppHeader, layoutOn } from '@/components/inbox/tabs';
import TradesCard from '../trades-card';
import HubCard, { type HubSearch } from '../hub-card';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'People on this job' };

/** N2: other trades, tasks and who can see progress, one layer down from the job page. Back returns to the job. */
export default async function PeoplePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ guest?: string; who?: string; guestError?: string } & HubSearch> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  const trades = isFeatureOn(eng, 'jobGuests');
  const hub = isFeatureOn(eng, 'jobTasks') || isFeatureOn(eng, 'jobViewers');
  if (!layoutOn(eng) || (!trades && !hub)) notFound();
  const db = await getDb();
  const e = await getEnquiry(db, eng.id, id);
  if (!e) notFound();
  const who = e.customerName ?? 'Enquiry';
  const { guest, who: guestWho, guestError } = sp;
  const notice = guest === 'texted' ? `Added – ${guestWho ?? 'they'} got a text with the link.` : guest === 'removed' ? 'Removed – their link no longer works.' : guest === 'posted' ? 'Sent to the trades.' : guest && guest in NOT_TEXTED ? `Added. ${NOT_TEXTED[guest as NotTexted]}` : undefined;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-16">
      <AppHeader title="People on this job" sub={who} back={{ href: `/inbox/${e.id}`, label: who }} />
      <div className="px-[18px] pt-1">
        {trades && <TradesCard db={db} eng={eng} e={e} error={guestError} notice={notice} />}
        {hub && <HubCard db={db} eng={eng} e={e} search={sp} />}
      </div>
    </main>
  );
}
