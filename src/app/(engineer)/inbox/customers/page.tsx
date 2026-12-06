import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { listCustomers } from '@/server/customers';
import { KIND_NAMES, formatPhone } from '@/domain/customer';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customers and landlords' };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const list = await listCustomers(await getDb(), eng.id, q);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Customers and landlords" sub="People you do work for, and their properties" back={{ href: '/inbox/paperwork', label: 'Paperwork' }} />
      <div className="space-y-4 px-[18px] pt-4">
        <form className="flex gap-2" role="search">
          <input name="q" defaultValue={q ?? ''} placeholder="Search name or postcode" aria-label="Search customers" className="min-h-12 min-w-0 flex-1 rounded-[12px] border-2 border-steel bg-white px-3 text-base" />
          <button className="min-h-12 rounded-[12px] border-2 border-steel px-4 font-bold">Search</button>
        </form>
        <Link href="/inbox/customers/new" className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">Add a customer</Link>
        <ul data-testid="customers-list" className="space-y-2">
          {list.length === 0 && <li className="text-dim">{q ? 'Nobody found.' : <Link href="/inbox/customers/new" className="flex min-h-14 items-center justify-center rounded-[12px] border-2 border-van font-bold text-van" data-testid="empty-action">Add your first customer</Link>}</li>}
          {list.map((c) => (
            <li key={c.id}>
              <Link href={`/inbox/customers/${c.id}`} className="block rounded-[12px] bg-white p-4">
                <b className="text-[17px]">{c.name}</b>
                <span className="block text-dim">{[KIND_NAMES[c.kind], formatPhone(c.phone), c.billingPostcode].filter(Boolean).join(' · ')}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
