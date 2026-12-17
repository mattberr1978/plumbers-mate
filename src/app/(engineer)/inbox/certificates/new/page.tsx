import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { KIND_NAMES } from '@/domain/customer';
import { KIND_LABEL, type RecordKind } from '@/domain/gsr';
import { getCustomer, listProperties, pickList, propertyAddress } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { CustomerSearchBox } from '@/components/inbox/customer-search';
import { Highlight } from '@/components/inbox/highlight';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { startAction } from '../actions';
import { bigBtn } from '../fields';
import { backTo, withFrom } from '../../back';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New gas safety record' };

const row = 'block rounded-[12px] bg-white p-4';

/**
 * Start a record with "Who's it for?": pick a saved customer and property, or add a new landlord / customer (saved as a
 * customer and property in the same step). There's no blank record with a free-typed landlord any more.
 */
export default async function NewRecordPage({ searchParams }: { searchParams: Promise<{ q?: string; customer?: string; property?: string; from?: string }> }) {
  const { q, customer, property, from } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = customer ? await getCustomer(db, eng.id, customer) : null;

  if (c) {
    const props = await listProperties(db, eng.id, c.id);
    const p = property ? props.find((x) => x.id === property) : props.length === 1 ? props[0] : undefined;
    if (!p && props.length === 0) redirect(`/inbox/customers/${c.id}/property/new?then=record`);
    if (p) {
      const kinds: RecordKind[] = [p.rented || c.kind === 'landlord' || c.kind === 'agent' ? 'landlord' : 'homeowner', 'service'];
      return (
        <main className="mx-auto min-h-dvh max-w-lg pb-28">
          <AppHeader title="Which record?" sub={`${c.name} · ${propertyAddress(p)}`} back={{ href: withFrom(`/inbox/certificates/new${props.length > 1 ? `?customer=${c.id}` : ''}`, from), label: 'Who’s it for?' }} />
          <div className="space-y-3 px-[18px] pt-4">
            {kinds.map((k, i) => (
              <form key={k} action={startAction.bind(null, c.id, p.id, k)}><button className={`${bigBtn} ${i === 0 ? 'bg-van text-white' : 'border-2 border-van text-van'}`}>{KIND_LABEL[k]}</button></form>
            ))}
          </div>
          <AppTabs eng={eng} active="paperwork" />
        </main>
      );
    }
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="Which property?" sub={c.name} back={{ href: withFrom('/inbox/certificates/new', from), label: 'Who’s it for?' }} />
        <div className="space-y-3 px-[18px] pt-4">
          <ul data-testid="pick-property" className="space-y-2">
            {props.map((x) => <li key={x.id}><Link href={withFrom(`/inbox/certificates/new?customer=${c.id}&property=${x.id}`, from)} className={row}><b className="text-[17px]">{propertyAddress(x)}</b>{x.tenantName && <span className="block text-dim">Tenant: {x.tenantName}</span>}</Link></li>)}
          </ul>
          <Link href={`/inbox/customers/${c.id}/property/new?then=record`} className="flex min-h-12 items-center font-bold text-van underline">+ Add property</Link>
        </div>
        <AppTabs eng={eng} active="paperwork" />
      </main>
    );
  }

  const list = await pickList(db, eng.id, q);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="New gas safety record" sub="Who’s it for?" back={backTo(from, 'paperwork')} />
      <div className="space-y-4 px-[18px] pt-4">
        <div className="grid grid-cols-2 gap-2">
          <Link href="/inbox/customers/new?kind=landlord&then=record" className={`${bigBtn} bg-van text-white`}>New landlord</Link>
          <Link href="/inbox/customers/new?then=record" className={`${bigBtn} border-2 border-van bg-white text-van`}>New customer</Link>
        </div>
        <CustomerSearchBox q={q} keep={{ ...(from ? { from } : {}) }} />
        {list.length === 0 && <p className="text-dim">{q?.trim() ? <>No one called <b>{q.trim()}</b>. Add them as a new landlord or customer above.</> : 'No customers yet. Add a new landlord or customer above.'}</p>}
        {list.length > 0 && <h2 className="font-cond text-[20px] font-bold">{q?.trim() ? 'Found' : 'Recent customers'}</h2>}
        <ul data-testid="pick-customer" className="-mt-2 overflow-hidden rounded-[14px] bg-white">
          {list.map(({ customer: x, properties }) => {
            // One home: straight to it. Several (a landlord): pick which on the next screen.
            const href = properties.length === 1 ? `/inbox/certificates/new?customer=${x.id}&property=${properties[0].id}` : `/inbox/certificates/new?customer=${x.id}`;
            return (
              <li key={x.id}>
                <Link href={withFrom(href, from)} className="flex min-h-[60px] items-center gap-3 border-b border-steel px-4 py-2 last:border-b-0">
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[17px]"><Highlight text={x.name} q={q} /> <span className="text-[14px] font-normal text-dim">{KIND_NAMES[x.kind]}</span></b>
                    <span className="block truncate text-[15px] text-van-2">{properties.length === 1 ? propertyAddress(properties[0]) : properties.length ? `${properties.length} properties` : 'No address yet'}</span>
                  </span>
                  <span aria-hidden className="text-dim">›</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
