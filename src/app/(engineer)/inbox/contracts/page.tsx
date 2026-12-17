import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { money } from '@/domain/contract-pay';
import { contractsOn, listContracts, payWeeks } from '@/server/contracts';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, moreHub } from '@/components/inbox/tabs';
import { ContractForm } from './form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Contract work' };

/** CW: the contracts Gary works lists for, with this week's earnings at a glance, and a new one. */
export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const eng = await requireEngineer();
  if (!contractsOn(eng)) notFound();
  const db = await getDb();
  const list = await listContracts(db, eng, true);
  const latest = await Promise.all(list.map(async (c) => (await payWeeks(db, eng, c, 1))[0] ?? null));

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Contract work" sub="Who sends you lists, what they pay, and what you’re owed" back={moreHub(eng)} />
      {error && <p role="alert" className="mx-[18px] mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}
      {list.length > 0 && (
        <ul className="mt-4 border-y border-steel bg-white" data-testid="contracts">
          {list.map((c, i) => (
            <li key={c.id} className="border-b border-steel last:border-0">
              <Link href={`/inbox/contracts/${c.id}`} className="flex min-h-[64px] items-center justify-between gap-3 px-[18px] py-2">
                <span><b className="block text-[18px]">{c.name}{!c.active && <span className="font-normal text-dim"> · finished</span>}</b>
                  <span className="text-[15px] text-dim">{c.cisRate ? `CIS ${c.cisRate}%` : 'Paid gross'}{latest[i] ? ` · latest week ${money(latest[i]!.net)} to come${latest[i]!.short ? ' · short ✕' : ''}` : ''}</span></span>
                <span aria-hidden className="text-dim">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <section className="px-[18px] pt-5">
        <h2 className="pb-2 font-cond text-[22px] font-semibold">{list.length ? 'Another contract' : 'Your first contract'}</h2>
        {!list.length && <p className="pb-3 text-dim">The company (or council) that sends you lists of addresses. Lists you add for it are priced as you go, and you can check every payment.</p>}
        <ContractForm c={null} />
      </section>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
