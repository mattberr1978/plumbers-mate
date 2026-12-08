import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { isCustomerKind, splitName, type CustomerKind } from '@/domain/customer';
import { enquiryPrefill } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { PLACES } from '../../back';
import { createCustomerAction } from '../actions';
import { CustomerFields, KindButtons, PropertyFields, bigBtn, card } from '../fields';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add a customer' };

type Search = { name?: string; kind?: string; enquiry?: string; then?: string; error?: string };

/**
 * Add a customer: first "Who are they?", then a form that fits. From an enquiry ("Save as customer") the form is
 * filled in from what we heard – nothing is saved until Gary taps Save.
 */
export default async function NewCustomerPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { name, kind, enquiry, then, error } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const pre = enquiry ? await enquiryPrefill(await getDb(), eng.id, enquiry) : null;
  const typed = !pre && name?.trim() ? splitName(name.trim().slice(0, 80)) : null;
  const keep = { ...(typed ? { name: name!.trim().slice(0, 80) } : {}), ...(pre ? { enquiry: pre.enquiryId } : {}), ...(then === 'record' || then === 'invoice' ? { then } : {}) };
  const href = (k: CustomerKind) => `/inbox/customers/new?${new URLSearchParams({ kind: k, ...keep })}`;
  const k = isCustomerKind(kind) ? kind : null;
  const finder = isFeatureOn(eng, 'addressFinder');
  const back = then === 'record' ? { href: '/inbox/certificates/new', label: 'Who’s it for?' } : then === 'invoice' ? { href: '/inbox/invoices/new', label: 'Who’s it for?' } : pre ? { href: `/inbox/${pre.enquiryId}`, label: 'Enquiry' } : layoutOn(eng) ? { href: '/inbox/customers', label: 'Customers' } : PLACES.customers;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={k === 'landlord' && then === 'record' ? 'New landlord' : 'Add a customer'} sub={pre ? 'From the enquiry – check it and tap Save' : undefined} back={back} />
      <div className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-alarm-soft px-3.5 py-2.5 font-bold text-alarm">{error}</p>}
        <h2 className="font-cond text-[22px] font-semibold">Who are they?</h2>
        <KindButtons href={href} current={k ?? undefined} />
        {k && (
          <form action={createCustomerAction} className="space-y-4">
            {pre && <input type="hidden" name="enquiry" value={pre.enquiryId} />}
            {keep.then && <input type="hidden" name="then" value={keep.then} />}
            <CustomerFields kind={k} value={typed ? { firstName: typed.firstName, surname: typed.surname } : pre ? { firstName: pre.firstName, surname: pre.surname, phone: pre.phone, address: { line1: pre.line1, town: pre.town, postcode: pre.postcode } } : {}} finder={finder} />
            {k === 'homeowner' ? (
              <div className={card}>
                <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="same" value="yes" defaultChecked className="size-6 accent-van" /><span className="font-semibold">Same as their address – this is where the work is</span></label>
              </div>
            ) : (
              <div className={card}>
                <h3 className="font-cond text-[20px] font-semibold">{k === 'contractor' ? 'Where’s the job? (optional)' : 'Their first property (optional)'}</h3>
                <PropertyFields same={false} rented={k !== 'contractor'} optional finder={finder} />
              </div>
            )}
            <button className={`${bigBtn} bg-van text-white`}>Save customer</button>
          </form>
        )}
      </div>
      <AppTabs eng={eng} active="customers" />
    </main>
  );
}
