import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { recentCustomerIds, searchCustomers } from '@/server/customers';
import type { Customer } from '@/db/schema';
import { Group, Row, primaryBtn } from '@/components/ui/grouped';
import { LETTERS, landingPropertyId, letterBar, letterOf } from '@/domain/customer-hub';
import { KIND_NAMES, formatPhone } from '@/domain/customer';
import { todayHomeOn } from '@/server/today';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { systemClock } from '@/domain/time';
import { groupCustomers } from '@/domain/layout-hubs';
import { customerRowInfo, hubCustomers } from '@/server/layout-hubs';
import { CustomerSearchBox } from '@/components/inbox/customer-search';
import { Highlight } from '@/components/inbox/highlight';
import { isShortSearch } from '@/domain/customer-search';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customers and landlords' };

/** N3: rows shown per group before "Show all". */
const FIRST = 5;
/** AP4: the people you dealt with last. */
const RECENT = 4;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ from?: string; q?: string; all?: string; letter?: string }> }) {
  const { from, q, all, letter: letterParam } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  if (layoutOn(eng)) {
    // AP4: search on top, then Recent, Landlords and agents, and Everyone (one letter at a time) as grouped rows.
    const { list, mode } = await hubCustomers(db, eng.id, q);
    const searching = mode !== 'all';
    const info = await customerRowInfo(db, eng, list, systemClock);
    const groups = groupCustomers(list).filter((g) => g.key === 'landlords');
    const recentIds = searching ? [] : await recentCustomerIds(db, eng.id, RECENT);
    const recent = recentIds.map((id) => list.find((c) => c.id === id)).filter((c): c is Customer => !!c);
    const letter = letterParam === 'other' ? '#' : LETTERS.includes(letterParam ?? '') ? letterParam! : null;
    const ofLetter = letter ? list.filter((c) => letterOf(c.name) === letter) : [];
    const bar = letterBar(list.map((c) => c.name));
    const rowFor = (c: Customer) => {
      const r = info.get(c.id);
      const landing = landingPropertyId(c.kind, r?.propertyIds ?? []);
      return (
        <Row key={c.id} href={landing ? `/inbox/customers/${c.id}/property/${landing}` : `/inbox/customers/${c.id}`}
          title={<Highlight text={c.name} q={q} />}
          sub={<Highlight text={[KIND_NAMES[c.kind], formatPhone(c.phone), c.billingPostcode].filter(Boolean).join(' · ')} q={q} />}
          value={r?.badge ? <span data-testid="gas-due-badge" className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${r.badge === 'overdue' ? 'bg-alarm text-white' : 'bg-ochre-soft text-ochre-ink'}`}>{r.badge === 'overdue' ? 'Overdue' : 'Check due'}</span> : undefined} />
      );
    };
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        {/* todayHome: reached from Paperwork or More, not a tab of its own. */}
        <AppHeader title="Customers" back={!todayHomeOn(eng) ? undefined : from === 'more' ? { href: '/inbox/more', label: 'More' } : { href: '/inbox/paperwork', label: 'Paperwork' }} />
        <div className="space-y-3 px-4 pt-3">
          <CustomerSearchBox q={q} />
          <Link href="/inbox/customers/new" className={primaryBtn} data-testid={list.length === 0 && !q?.trim() ? 'empty-action' : undefined}>Add a customer</Link>
        </div>
        {mode === 'recent' && <p className="mx-4 mt-3 px-4 text-[13px] text-dim">Type 3 or more letters to search. Your most recent customers:</p>}
        {list.length === 0 && (mode === 'search'
          ? <p className="mx-4 mt-4 px-4 text-dim">No one called <b>{q!.trim()}</b> – <Link href={`/inbox/customers/new?name=${encodeURIComponent(q!.trim())}`} className="font-bold text-van underline">Add them as a new customer</Link></p>
          : <p className="mx-4 mt-4 rounded-[12px] bg-white p-4 text-center text-[17px]" data-testid="customers-empty">No customers yet – add the landlords and homeowners you work for, and their gas checks come round on their own.</p>)}
        <div data-testid="customers-list">
          {searching && list.length > 0 && <Group testId="customers-results">{list.map(rowFor)}</Group>}
          {!searching && recent.length > 0 && <Group title="Recent" testId="customers-recent">{recent.map(rowFor)}</Group>}
          {!searching && groups.map((g) => {
            const shown = all === '1' ? g.items : g.items.slice(0, FIRST);
            return (
              <Group key={g.key} title={`${g.title} · ${g.items.length}`} testId={`customers-${g.key}`}
                footer={shown.length < g.items.length ? <Link href="/inbox/customers?all=1" data-testid="customers-show-all" className="font-semibold text-cold-ink underline">Show all {g.items.length}</Link> : undefined}>
                {shown.map(rowFor)}
              </Group>
            );
          })}
          {!searching && list.length > 0 && (
            <Group title={letter ? `Everyone – ${letter}` : 'Everyone – tap a letter'} testId="customers-everyone">
              <nav id="az" aria-label="Show customers by letter" data-testid="letter-bar" className="grid grid-cols-9">
                {bar.map(({ letter: l, present }) => present
                  ? <Link key={l} scroll={false} href={`/inbox/customers?letter=${l === '#' ? 'other' : l}#az`} aria-current={l === letter ? 'true' : undefined} className={`flex min-h-11 items-center justify-center font-semibold ${l === letter ? 'bg-van text-white' : 'text-van'}`}>{l}</Link>
                  : <span key={l} aria-hidden className="flex min-h-11 items-center justify-center text-steel">{l}</span>)}
              </nav>
              {ofLetter.map(rowFor)}
            </Group>
          )}
        </div>
        <AppTabs eng={eng} active={todayHomeOn(eng) && from === 'more' ? 'more' : 'customers'} />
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
