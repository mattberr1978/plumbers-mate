import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getCustomer, listProperties, pickList, propertyAddress } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { quickItems } from '@/server/invoices';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { createInvoiceAction } from '../actions';
import { LineRows } from '../lines-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New invoice' };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ customer?: string; property?: string; line?: string; q?: string; error?: string }> }) {
  const { customer, property, line, q, error } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'invoices') || !isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = customer ? await getCustomer(db, eng.id, customer) : null;
  const lineText = line?.trim().slice(0, 120) || '';
  const keepLine = lineText ? `&line=${encodeURIComponent(lineText)}` : '';
  if (!c) {
    const all = await pickList(db, eng.id, q);
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="New invoice" sub="Who’s it for?" back={{ href: '/inbox/invoices', label: 'Money' }} />
        <div className="space-y-4 px-[18px] pt-4">
          <Link href="/inbox/customers/new?then=invoice" className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">New customer</Link>
          <form className="flex gap-2" role="search">
            {lineText && <input type="hidden" name="line" value={lineText} />}
            <input name="q" defaultValue={q ?? ''} placeholder="Name, street or postcode" aria-label="Search customers" className="min-h-12 min-w-0 flex-1 rounded-[12px] border-2 border-steel bg-white px-3 text-base" />
            <button className="min-h-12 rounded-[12px] border-2 border-steel px-4 font-bold">Search</button>
          </form>
          <ul data-testid="pick-customer" className="space-y-2">
            {all.length === 0 && <li className="text-dim">{q ? 'Nobody found.' : 'No customers yet.'} Add them with New customer.</li>}
            {all.map(({ customer: x, properties }) => (
              <li key={x.id}>
                <Link href={`/inbox/invoices/new?customer=${x.id}${keepLine}`} className="block rounded-[12px] bg-white p-4"><b className="text-[17px]">{x.name}</b>{properties[0] && <span className="block text-dim">{propertyAddress(properties[0])}{properties.length > 1 ? ` and ${properties.length - 1} more` : ''}</span>}</Link>
              </li>
            ))}
          </ul>
        </div>
        <AppTabs eng={eng} active="hours" />
      </main>
    );
  }
  const [props, quick] = await Promise.all([listProperties(db, eng.id, c.id), quickItems(eng)]);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="New invoice" sub={c.name} back={{ href: `/inbox/invoices/new${lineText ? `?line=${encodeURIComponent(lineText)}` : ''}`, label: 'Who’s it for?' }} />
      <form action={createInvoiceAction.bind(null, c.id)} className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        {props.length > 0 && (
          <label className="block"><span className="font-semibold">Job address</span>
            <select name="propertyId" defaultValue={props.some((p) => p.id === property) ? property : props[0].id} className="mt-1 min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base">
              {props.map((p) => <option key={p.id} value={p.id}>{propertyAddress(p)}</option>)}
            </select>
          </label>
        )}
        {lineText && <p className="rounded-[12px] bg-white p-3 font-semibold">“{lineText}” is filled in below – type the price.</p>}
        <p className="text-dim">Type how many of each. Leave the rest blank.</p>
        <LineRows quick={quick} lines={lineText ? [{ description: lineText, quantity: 1, unitPence: 0 }] : undefined} blanks={3} />
        <button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Make the invoice</button>
      </form>
      <AppTabs eng={eng} active="hours" />
    </main>
  );
}
