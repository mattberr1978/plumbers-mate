import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { formatPhone } from '@/domain/customer';
import { getCustomer, getProperty } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { savePropertyAction } from '../../../actions';
import { PropertyFields, bigBtn, card } from '../../../fields';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Property' };

/** Add a property (pid "new") or edit one. */
export default async function PropertyPage({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ then?: string; error?: string }> }) {
  const [{ id, pid }, { then, error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = await getCustomer(db, eng.id, id);
  if (!c) notFound();
  const p = pid === 'new' ? null : await getProperty(db, eng.id, c.id, pid);
  if (pid !== 'new' && !p) notFound();
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={p ? 'Edit property' : c.kind === 'landlord' ? 'Add their property' : 'Add a property'} sub={c.name} back={{ href: `/inbox/customers/${c.id}`, label: c.name }} />
      <form action={savePropertyAction.bind(null, c.id, p?.id ?? null)} className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-alarm-soft px-3.5 py-2.5 font-bold text-alarm">{error}</p>}
        {then === 'record' && <input type="hidden" name="then" value="record" />}
        <div className={card}>
          <PropertyFields
            same={!p && c.kind === 'homeowner'}
            value={p ? { line1: p.address, line2: p.line2, town: p.town, postcode: p.postcode } : {}}
            rented={p ? p.rented : c.kind === 'landlord' || c.kind === 'agent'}
            tenantName={p?.tenantName} tenantPhone={formatPhone(p?.tenantPhone)}
            finder={isFeatureOn(eng, 'addressFinder')}
          />
        </div>
        <button className={`${bigBtn} bg-van text-white`}>Save property</button>
      </form>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
