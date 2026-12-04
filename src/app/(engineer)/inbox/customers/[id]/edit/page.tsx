import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { isCustomerKind, type CustomerKind } from '@/domain/customer';
import { getCustomer } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { formatPhone } from '@/domain/customer';
import { updateCustomerAction } from '../../actions';
import { CustomerFields, KindButtons, bigBtn } from '../../fields';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Edit customer' };

export default async function EditCustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kind?: string; error?: string }> }) {
  const [{ id }, { kind, error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const c = await getCustomer(await getDb(), eng.id, id);
  if (!c) notFound();
  const k: CustomerKind = isCustomerKind(kind) ? kind : c.kind;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Edit details" sub={c.name} back={{ href: `/inbox/customers/${c.id}`, label: c.name }} />
      <div className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-alarm-soft px-3.5 py-2.5 font-bold text-alarm">{error}</p>}
        <h2 className="font-cond text-[22px] font-semibold">Who are they?</h2>
        <KindButtons href={(x) => `/inbox/customers/${c.id}/edit?kind=${x}`} current={k} />
        <form action={updateCustomerAction.bind(null, c.id)} className="space-y-4">
          <CustomerFields kind={k} value={{ firstName: c.firstName, surname: c.surname, companyName: c.companyName ?? (k !== c.kind ? c.name : ''), landlordName: c.landlordName, phone: formatPhone(c.phone), email: c.email, address: { line1: c.billingAddress, line2: c.billingLine2, town: c.billingTown, postcode: c.billingPostcode } }} finder={isFeatureOn(eng, 'addressFinder')} />
          <p className="text-sm text-dim">Records and invoices you’ve already made keep the details they were made with.</p>
          <button className={`${bigBtn} bg-van text-white`}>Save changes</button>
        </form>
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
