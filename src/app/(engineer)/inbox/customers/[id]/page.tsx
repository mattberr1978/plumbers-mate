import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getCustomer, listProperties } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { addPropertyAction } from '../actions';
import { startAction } from '../../certificates/actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customer' };
const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = await getCustomer(db, eng.id, id);
  if (!c) notFound();
  const props = await listProperties(db, eng.id, c.id);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={c.name} sub={[c.phone, c.email].filter(Boolean).join(' · ') || undefined} back={{ href: '/inbox/customers', label: 'Customers' }} />
      <div className="space-y-4 px-[18px] pt-4">
        {(c.billingAddress || c.billingPostcode) && (
          <p className="rounded-[12px] bg-white p-4"><span className="block text-sm text-dim">Billing address</span>{[c.billingAddress, c.billingPostcode].filter(Boolean).join(', ')}</p>
        )}
        {isFeatureOn(eng, 'invoices') && <Link href={`/inbox/invoices/new?customer=${c.id}`} className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">New invoice</Link>}
        <h2 className="font-cond text-[22px] font-semibold">Properties</h2>
        <ul data-testid="properties-list" className="space-y-2">
          {props.length === 0 && <li className="text-dim">No properties yet.</li>}
          {props.map((p) => (
            <li key={p.id} className="rounded-[12px] bg-white p-4">
              <b className="text-[17px]">{p.address}</b>
              <span className="block text-dim">{[p.postcode, p.rented ? 'Rented' : 'Not rented'].filter(Boolean).join(' · ')}</span>
              {(p.tenantName || p.tenantPhone) && <span className="block text-dim">Tenant: {[p.tenantName, p.tenantPhone].filter(Boolean).join(', ')}</span>}
              {isFeatureOn(eng, 'certificates') && (
                <div className="flex flex-wrap gap-x-3">
                <form action={startAction.bind(null, c.id, p.id, p.rented ? 'landlord' : 'homeowner')} className="mt-2"><button className="min-h-12 rounded-[12px] border-2 border-van px-4 font-bold text-van">Start a gas safety record</button></form>
                <form action={startAction.bind(null, c.id, p.id, 'service')} className="mt-2"><button className="min-h-12 rounded-[12px] border-2 border-van px-4 font-bold text-van">Start a boiler service record</button></form>
                </div>
              )}
            </li>
          ))}
        </ul>
        <form action={addPropertyAction.bind(null, c.id)} className="space-y-3 rounded-[12px] bg-white p-4">
          <h3 className="font-cond text-[20px] font-semibold">Add a property</h3>
          {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
          <label className="block"><span className="font-semibold">Address</span><input name="address" required className={input} /></label>
          <label className="block"><span className="font-semibold">Postcode</span><input name="postcode" className={input} /></label>
          <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="rented" value="yes" className="size-6" /><span className="font-semibold">It’s rented out</span></label>
          <label className="block"><span className="font-semibold">Tenant name (optional)</span><input name="tenantName" className={input} /></label>
          <label className="block"><span className="font-semibold">Tenant phone (optional)</span><input name="tenantPhone" inputMode="tel" className={input} /></label>
          <button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Save property</button>
        </form>
      </div>
      <AppTabs eng={eng} active="hours" />
    </main>
  );
}
