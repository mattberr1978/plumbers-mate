import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { billingAddress, getCustomer, listProperties, pickList, propertyAddress } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { quickItems } from '@/server/invoices';
import { requireEngineer } from '@/server/session';
import { invoiceLines } from '@/server/fault-finder';
import { CustomerSearchBox } from '@/components/inbox/customer-search';
import { Highlight } from '@/components/inbox/highlight';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { createInvoiceAction } from '../actions';
import { LineRows } from '../lines-form';
import { backTo, withFrom } from '../../back';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New invoice' };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ customer?: string; property?: string; line?: string; ff?: string; q?: string; error?: string; from?: string }> }) {
  const { customer, property, line, ff, q, error, from } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'invoices') || !isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = customer ? await getCustomer(db, eng.id, customer) : null;
  const lineText = line?.trim().slice(0, 120) || '';
  // Z2: from the fault finder – the parts fitted become lines (price left to type).
  const ffParts = await invoiceLines(db, eng, ff);
  const ffKeep = ffParts.length ? `&ff=${ff}` : '';
  const keepLine = (lineText ? `&line=${encodeURIComponent(lineText)}` : '') + ffKeep;
  if (!c) {
    const all = await pickList(db, eng.id, q);
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="New invoice" sub="Who’s it for?" back={backTo(from, 'paperwork')} />
        <div className="space-y-4 px-[18px] pt-4">
          <Link href="/inbox/customers/new?then=invoice" className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">New customer</Link>
          <CustomerSearchBox q={q} keep={{ ...(from ? { from } : {}), ...(lineText ? { line: lineText } : {}), ...(ffKeep && ff ? { ff } : {}) }} />
          <ul data-testid="pick-customer" className="space-y-2">
            {all.length === 0 && <li className="text-dim">{q?.trim() ? <>No one called <b>{q.trim()}</b>.</> : 'No customers yet.'} Add them with New customer.</li>}
            {all.map(({ customer: x, properties }) => (
              <li key={x.id}>
                <Link href={withFrom(`/inbox/invoices/new?customer=${x.id}${keepLine}`, from)} className="block rounded-[12px] bg-white p-4"><b className="text-[17px]"><Highlight text={x.name} q={q} /></b>{properties[0] && <span className="block text-dim">{propertyAddress(properties[0])}{properties.length > 1 ? ` and ${properties.length - 1} more` : ''}</span>}</Link>
              </li>
            ))}
          </ul>
        </div>
        <AppTabs eng={eng} active="paperwork" />
      </main>
    );
  }
  const [props, quick] = await Promise.all([listProperties(db, eng.id, c.id), quickItems(eng)]);
  const billTo = billingAddress(c);
  // Came from a certificate for one of the customer's properties: start with that property as the job address.
  const fromProperty = props.find((p) => p.id === property);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="New invoice" sub={c.name} back={{ href: withFrom(`/inbox/invoices/new${lineText ? `?line=${encodeURIComponent(lineText)}` : ''}`, from), label: 'Who’s it for?' }} />
      <form action={createInvoiceAction.bind(null, c.id)} className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <div className="group space-y-3 rounded-[12px] bg-white p-4" data-testid="job-address">
          <input type="hidden" name="addressChoice" value="1" />
          <p className="text-sm text-dim">Bill to: <b className="text-ink">{c.name}</b>{billTo ? `, ${billTo}` : ''}</p>
          <label className="flex min-h-12 items-center gap-3 font-semibold">
            <input id="sameAddress" type="checkbox" name="sameAddress" defaultChecked={!fromProperty} className="size-6 accent-van" />
            Job address is the same as the customer’s address
          </label>
          <div className="space-y-3 group-has-[#sameAddress:checked]:hidden">
            {props.length > 0 && (
              <label className="block"><span className="font-semibold">Job address</span>
                <select name="propertyId" defaultValue={fromProperty ? fromProperty.id : props[0].id} className="mt-1 min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base">
                  {props.map((p) => <option key={p.id} value={p.id}>{propertyAddress(p)}</option>)}
                  <option value="other">Somewhere else – type it below</option>
                </select>
              </label>
            )}
            <label className="block"><span className="font-semibold">{props.length > 0 ? 'Or type it here' : 'Job address'}</span>
              <textarea name="jobAddress" rows={2} placeholder="e.g. Flat 2, 9 Elm Road, SE12 9XX" className="mt-1 w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-base" />
            </label>
          </div>
        </div>
        {lineText && <p className="rounded-[12px] bg-white p-3 font-semibold">“{lineText}” is filled in below – type the price.</p>}
        <p className="text-dim">Type how many of each. Leave the rest blank.</p>
        {ffParts.length > 0 && <p className="rounded-[12px] bg-white p-3 font-semibold" data-testid="ff-lines">Parts from the fault finder are filled in below – type the prices.</p>}
        <LineRows quick={quick} lines={lineText || ffParts.length ? [...(lineText ? [lineText] : []), ...ffParts].map((d) => ({ description: d, quantity: 1, unitPence: 0 })) : undefined} blanks={3} />
        <button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Make the invoice</button>
      </form>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
