import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { listCustomers, searchCustomers } from '@/server/customers';
import { KIND_NAMES, formatPhone } from '@/domain/customer';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { systemClock } from '@/domain/time';
import { groupCustomers } from '@/domain/layout-hubs';
import { customerRowInfo } from '@/server/layout-hubs';
import { CustomerSearchBox } from '@/components/inbox/customer-search';
import { Highlight } from '@/components/inbox/highlight';
import { isShortSearch } from '@/domain/customer-search';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customers and landlords' };

/** N3: rows shown per group before "Show all". */
const FIRST = 5;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; all?: string }> }) {
  const { q, all } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  if (layoutOn(eng)) {
    // N3: the Customers tab – search on top, then Landlords and agents and Homeowners, each row with properties and gas check due.
    const searching = !!q?.trim() && !isShortSearch(q);
    const list = searching ? await searchCustomers(db, eng.id, q) : await listCustomers(db, eng.id);
    const info = await customerRowInfo(db, eng, list, systemClock);
    const groups = groupCustomers(list);
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="Customers" sub="Landlords, agents and homeowners, and their properties" />
        <div className="space-y-4 px-[18px] pt-4">
          <CustomerSearchBox q={q} />
          {q?.trim() && !searching && <p className="text-sm text-dim">Type 3 or more letters to search.</p>}
          {list.length === 0 && (searching
            ? <p className="text-dim">No one called <b>{q!.trim()}</b> – <Link href={`/inbox/customers/new?name=${encodeURIComponent(q!.trim())}`} className="font-bold text-van underline">Add them as a new customer</Link></p>
            : <p className="rounded-[12px] bg-white p-4 text-center text-[17px]" data-testid="customers-empty">No customers yet – add the landlords and homeowners you work for, and their gas checks come round on their own.</p>)}
          <Link href="/inbox/customers/new" className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white" data-testid={list.length === 0 && !searching ? 'empty-action' : undefined}>Add a customer</Link>
          <div data-testid="customers-list" className="space-y-4">
            {groups.map((g) => {
              const shown = searching || all === '1' ? g.items : g.items.slice(0, FIRST);
              return (
                <section key={g.key} data-testid={`customers-${g.key}`} aria-labelledby={`cg-${g.key}`}>
                  <h2 id={`cg-${g.key}`} className="mb-1.5 font-cond text-[15px] font-bold tracking-[0.08em] text-dim uppercase">{g.title} · {g.items.length}</h2>
                  <ul className="space-y-2">
                    {shown.map((c) => {
                      const row = info.get(c.id);
                      return (
                        <li key={c.id}>
                          <Link href={`/inbox/customers/${c.id}`} className="flex min-h-[64px] items-center justify-between gap-3 rounded-[12px] bg-white p-4">
                            <span className="min-w-0">
                              <b className="block truncate text-[17px]"><Highlight text={c.name} q={q} /></b>
                              <span className="block text-dim"><Highlight text={[KIND_NAMES[c.kind], formatPhone(c.phone), c.billingPostcode].filter(Boolean).join(' · ')} q={q} /></span>
                              {row && row.properties > 0 && <span className="block text-sm text-dim">{row.properties} {row.properties === 1 ? 'property' : 'properties'}</span>}
                            </span>
                            {row?.badge && <span data-testid="gas-due-badge" className={`shrink-0 rounded-full px-2.5 py-1 text-[13px] font-bold ${row.badge === 'overdue' ? 'bg-alarm text-white' : 'bg-ochre-soft text-ochre-ink'}`}>{row.badge === 'overdue' ? 'Gas check overdue' : 'Gas check due'}</span>}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                  {shown.length < g.items.length && <Link href="/inbox/customers?all=1" data-testid="customers-show-all" className="mt-2 flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel bg-white font-bold">Show all ({g.items.length})</Link>}
                </section>
              );
            })}
          </div>
        </div>
        <AppTabs eng={eng} active="customers" />
      </main>
    );
  }
  const list = await searchCustomers(db, eng.id, q);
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
