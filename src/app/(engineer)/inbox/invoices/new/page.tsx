import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getCustomer, listCustomers, listProperties } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { quickItems } from '@/server/invoices';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { createInvoiceAction } from '../actions';
import { LineRows } from '../lines-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New invoice' };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ customer?: string; error?: string }> }) {
  const { customer, error } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'invoices') || !isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = customer ? await getCustomer(db, eng.id, customer) : null;
  if (!c) {
    const all = await listCustomers(db, eng.id);
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="New invoice" sub="Who is it for?" back={{ href: '/inbox/invoices', label: 'Money' }} />
        <div className="space-y-3 px-[18px] pt-4">
          <ul data-testid="pick-customer" className="space-y-2">
            {all.length === 0 && <li className="text-dim">No customers yet. Add one first.</li>}
            {all.map((x) => <li key={x.id}><Link href={`/inbox/invoices/new?customer=${x.id}`} className="block rounded-[12px] bg-white p-4 text-[17px] font-bold">{x.name}</Link></li>)}
          </ul>
          <Link href="/inbox/customers/new" className="block min-h-12 text-center font-semibold underline">Add a new customer</Link>
        </div>
        <AppTabs eng={eng} active="hours" />
      </main>
    );
  }
  const [props, quick] = await Promise.all([listProperties(db, eng.id, c.id), quickItems(eng)]);
  const billTo = [c.billingAddress, c.billingPostcode].filter(Boolean).join(', ');
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="New invoice" sub={c.name} back={{ href: '/inbox/invoices/new', label: 'Customers' }} />
      <form action={createInvoiceAction.bind(null, c.id)} className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <div className="group space-y-3 rounded-[12px] bg-white p-4" data-testid="job-address">
          <input type="hidden" name="addressChoice" value="1" />
          <p className="text-sm text-dim">Bill to: <b className="text-ink">{c.name}</b>{billTo ? `, ${billTo}` : ''}</p>
          <label className="flex min-h-12 items-center gap-3 font-semibold">
            <input id="sameAddress" type="checkbox" name="sameAddress" defaultChecked className="size-6 accent-van" />
            Job address is the same as the customer’s address
          </label>
          <div className="space-y-3 group-has-[#sameAddress:checked]:hidden">
            {props.length > 0 && (
              <label className="block"><span className="font-semibold">Where was the job?</span>
                <select name="propertyId" defaultValue={props[0].id} className="mt-1 min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base">
                  {props.map((p) => <option key={p.id} value={p.id}>{p.address}{p.postcode ? `, ${p.postcode}` : ''}</option>)}
                  <option value="other">Somewhere else – type it below</option>
                </select>
              </label>
            )}
            <label className="block"><span className="font-semibold">{props.length > 0 ? 'Or type the job address' : 'Job address'}</span>
              <textarea name="jobAddress" rows={2} placeholder="e.g. Flat 2, 9 Elm Road, SE12 9XX" className="mt-1 w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-base" />
            </label>
          </div>
        </div>
        <p className="text-dim">Type how many of each. Leave the rest blank.</p>
        <LineRows quick={quick} blanks={3} />
        <button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Make the invoice</button>
      </form>
      <AppTabs eng={eng} active="hours" />
    </main>
  );
}
