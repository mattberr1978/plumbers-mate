import { notFound } from 'next/navigation';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { createCustomerAction } from '../actions';

export const dynamic = 'force-dynamic';
const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';
export const metadata = { title: 'Add a customer' };

export default async function NewCustomerPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Add a customer" back={{ href: '/inbox/customers', label: 'Customers' }} />
      <form action={createCustomerAction} className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-alarm-soft px-3.5 py-2.5 font-bold text-alarm">{error}</p>}
        <label className="block"><span className="font-semibold">Name</span><input name="name" required className={input} /></label>
        <label className="block"><span className="font-semibold">Phone</span><input name="phone" inputMode="tel" className={input} /></label>
        <label className="block"><span className="font-semibold">Email</span><input name="email" type="email" inputMode="email" className={input} /></label>
        <label className="block"><span className="font-semibold">Billing address</span><input name="billingAddress" className={input} /></label>
        <label className="block"><span className="font-semibold">Billing postcode</span><input name="billingPostcode" className={input} /></label>
        <button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Save customer</button>
      </form>
      <AppTabs eng={eng} active="hours" />
    </main>
  );
}
