import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { KIND_NAMES } from '@/domain/customer';
import { KIND_LABEL, type RecordKind } from '@/domain/gsr';
import { getCustomer, listProperties, pickList, propertyAddress } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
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
        <form className="flex gap-2" role="search">
          {from && <input type="hidden" name="from" value={from} />}
          <input name="q" defaultValue={q ?? ''} placeholder="Name, street or postcode" aria-label="Search customers" className="min-h-12 min-w-0 flex-1 rounded-[12px] border-2 border-steel bg-white px-3 text-base" />
          <button className="min-h-12 rounded-[12px] border-2 border-steel px-4 font-bold">Search</button>
        </form>
        <ul data-testid="pick-customer" className="space-y-2">
          {list.length === 0 && <li className="text-dim">{q ? 'Nobody found. Add them as a new landlord or customer above.' : 'No customers yet. Add a new landlord or customer above.'}</li>}
          {list.map(({ customer: x, properties }) => (
            <li key={x.id} className="rounded-[12px] bg-white p-4">
              <Link href={withFrom(`/inbox/certificates/new?customer=${x.id}`, from)} className="block"><b className="text-[17px]">{x.name}</b> <span className="text-sm text-dim">{KIND_NAMES[x.kind]}</span></Link>
              {properties.map((p) => <Link key={p.id} href={withFrom(`/inbox/certificates/new?customer=${x.id}&property=${p.id}`, from)} className="flex min-h-12 items-center font-semibold text-van underline">{propertyAddress(p)}</Link>)}
            </li>
          ))}
        </ul>
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
