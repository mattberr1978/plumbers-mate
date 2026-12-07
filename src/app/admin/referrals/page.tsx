import { getDb } from '@/db/client';
import { REWARD_COPY, SOURCE_LABEL, STATUSES, asSource } from '@/domain/referrals';
import { listAllLeads } from '@/server/referrals';
import { markRewardGivenAction, setLeadStatusAction } from './actions';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = { new: 'New', contacted: 'Contacted', joined: 'Joined', not_interested: 'Not interested' };

export default async function ReferralsAdminPage() {
  const leads = await listAllLeads(await getDb());
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Referrals</h1>
        <p className="mt-1 text-slate-600">People who asked to try Plumbers Mate, and who introduced them. Rule shown to engineers: “{REWARD_COPY}” Rewards are given by hand for now.</p>
      </div>
      {leads.length === 0 ? <p className="text-slate-600">No one yet.</p> : (
        <ul className="divide-y rounded-lg border" data-testid="lead-list">
          {leads.map((l) => (
            <li key={l.id} className="space-y-2 p-4" data-testid="lead-row">
              <p className="font-semibold">{l.name} · {l.trade} · {l.phone}{l.postcode ? ` · ${l.postcode}` : ''}</p>
              <p className="text-sm text-slate-600">
                {l.referrerName ? `${l.referrerName} · ${SOURCE_LABEL[asSource(l.source)]}` : 'No referrer'}
                {l.selfReferral && ' · own number – no reward'}
                {!l.selfReferral && l.alreadyUser && ' · already a user – no reward'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{STATUS_LABEL[l.status] ?? l.status}{l.rewardGivenAt ? ' – reward given ✓' : ''}</span>
                {STATUSES.filter((s) => s !== l.status).map((s) => (
                  <form key={s} action={setLeadStatusAction}>
                    <input type="hidden" name="id" value={l.id} />
                    <input type="hidden" name="status" value={s} />
                    <button className="min-h-11 rounded-lg border-2 border-slate-300 px-3 font-semibold">{STATUS_LABEL[s]}</button>
                  </form>
                ))}
                {l.status === 'joined' && l.referrerId && !l.selfReferral && !l.alreadyUser && !l.rewardGivenAt && (
                  <form action={markRewardGivenAction}>
                    <input type="hidden" name="id" value={l.id} />
                    <button className="min-h-11 rounded-lg bg-green-700 px-3 font-semibold text-white">Reward given</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
