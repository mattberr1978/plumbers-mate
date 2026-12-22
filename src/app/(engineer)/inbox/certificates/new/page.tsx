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
import { Group, Row, primaryBtn, secondaryBtn, plainBtn } from '@/components/ui/grouped';
import { backTo, withFrom } from '../../back';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New gas safety record' };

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
          <div className="mx-4 mt-4 space-y-3">
            {kinds.map((k, i) => (
              <form key={k} action={startAction.bind(null, c.id, p.id, k)}><button className={i === 0 ? primaryBtn : secondaryBtn}>{KIND_LABEL[k]}</button></form>
            ))}
          </div>
          <AppTabs eng={eng} active="paperwork" />
        </main>
      );
    }
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="Which property?" sub={c.name} back={{ href: withFrom('/inbox/certificates/new', from), label: 'Who’s it for?' }} />
        <Group testId="pick-property" footer={<Link href={`/inbox/customers/${c.id}/property/new?then=record`} className={plainBtn}>+ Add property</Link>}>
          {props.map((x) => <Row key={x.id} href={withFrom(`/inbox/certificates/new?customer=${c.id}&property=${x.id}`, from)} title={propertyAddress(x)} sub={x.tenantName ? `Tenant: ${x.tenantName}` : undefined} />)}
        </Group>
        <AppTabs eng={eng} active="paperwork" />
      </main>
    );
  }

  const list = await pickList(db, eng.id, q);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="New gas safety record" sub="Who’s it for?" back={backTo(from, 'paperwork')} />
      <div className="mx-4 mt-4 grid grid-cols-2 gap-3">
        <Link href="/inbox/customers/new?kind=landlord&then=record" className={primaryBtn}>New landlord</Link>
        <Link href="/inbox/customers/new?then=record" className={secondaryBtn}>New customer</Link>
      </div>
      <div className="mx-4 mt-4"><CustomerSearchBox q={q} keep={{ ...(from ? { from } : {}) }} /></div>
      {list.length === 0 && <p className="mx-4 mt-4 px-4 text-dim">{q?.trim() ? <>No one called <b>{q.trim()}</b>. Add them as a new landlord or customer above.</> : 'No customers yet. Add a new landlord or customer above.'}</p>}
      {list.length > 0 && (
        <Group title={q?.trim() ? 'Found' : 'Recent customers'} testId="pick-customer">
          {list.map(({ customer: x, properties }) => {
            // One home: straight to it. Several (a landlord): pick which on the next screen.
            const href = properties.length === 1 ? `/inbox/certificates/new?customer=${x.id}&property=${properties[0].id}` : `/inbox/certificates/new?customer=${x.id}`;
            return <Row key={x.id} href={withFrom(href, from)} title={<><Highlight text={x.name} q={q} /> <span className="text-[15px] font-normal text-dim">{KIND_NAMES[x.kind]}</span></>} sub={properties.length === 1 ? propertyAddress(properties[0]) : properties.length ? `${properties.length} properties` : 'No address yet'} />;
          })}
        </Group>
      )}
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
