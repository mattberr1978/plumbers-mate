import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { searchCustomers } from '@/server/customers';
import { KIND_NAMES, formatPhone } from '@/domain/customer';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { CustomerSearchBox } from '@/components/inbox/customer-search';
import { Highlight } from '@/components/inbox/highlight';
import { isShortSearch } from '@/domain/customer-search';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customers and landlords' };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const list = await searchCustomers(await getDb(), eng.id, q);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Customers and landlords" sub="People you do work for, and their properties" back={{ href: '/inbox/paperwork', label: 'Paperwork' }} />
      <div className="space-y-4 px-[18px] pt-4">
        <CustomerSearchBox q={q} />
        <Link href="/inbox/customers/new" className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">Add a customer</Link>
        {isShortSearch(q) && list.length > 0 && <p className="text-sm text-dim">{q?.trim() ? 'Type 3 or more letters to search. ' : ''}Your most recent customers:</p>}
        <ul data-testid="customers-list" className="space-y-2">
          {list.length === 0 && (q?.trim() && !isShortSearch(q)
            ? <li className="text-dim">No one called <b>{q.trim()}</b> – <Link href={`/inbox/customers/new?name=${encodeURIComponent(q.trim())}`} className="font-bold text-van underline">Add them as a new customer</Link></li>
            : <li><Link href="/inbox/customers/new" className="flex min-h-14 items-center justify-center rounded-[12px] border-2 border-van font-bold text-van" data-testid="empty-action">Add your first customer</Link></li>)}
          {list.map((c) => (
            <li key={c.id}>
              <Link href={`/inbox/customers/${c.id}`} className="block rounded-[12px] bg-white p-4">
                <b className="text-[17px]"><Highlight text={c.name} q={q} /></b>
                <span className="block text-dim"><Highlight text={[KIND_NAMES[c.kind], formatPhone(c.phone), c.billingPostcode].filter(Boolean).join(' · ')} q={q} /></span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <AppTabs eng={eng} active="customers" />
    </main>
  );
}
