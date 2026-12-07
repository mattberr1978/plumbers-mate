import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { REWARD_COPY, leadStatusLabel } from '@/domain/referrals';
import { isFeatureOn } from '@/server/features';
import { listMyReferrals } from '@/server/referrals';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'People you’ve introduced' };

export default async function ReferralsPage() {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'referrals')) redirect('/inbox');
  const mine = await listMyReferrals(await getDb(), eng.id);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="People you’ve introduced" sub={REWARD_COPY} />
      <div className="space-y-3 px-[18px] pt-4">
        {mine.length === 0 ? (
          <p className="rounded-[12px] bg-white p-4 text-dim">No one yet. When another trade opens a job link you sent and asks to try Plumbers Mate, they’ll show here.</p>
        ) : (
          <ul data-testid="my-referrals" className="overflow-hidden rounded-[12px] bg-white">
            {mine.map((r, i) => (
              <li key={i} className="border-b border-steel px-4 py-3 last:border-b-0">
                <span className="block text-[17px] font-bold">{r.name} · {r.trade}</span>
                <span className="block text-[14.5px] text-dim">{leadStatusLabel(r.status, r.rewardGiven)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <AppTabs eng={eng} active="settings" />
    </main>
  );
}
