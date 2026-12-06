import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { kindOf } from '@/domain/gsr';
import { getRecord } from '@/server/certificates';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { detailsAction } from '../../actions';
import { Text, bigBtn } from '../../fields';
import { AddressBoxes } from '@/components/address-boxes';
import { DateWithShortcuts } from '@/components/date-shortcuts';
import { formatPhone } from '@/domain/customer';

const box = 'rounded-[12px] bg-white p-4';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Landlord and property' };

export default async function DetailsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const found = await getRecord(await getDb(), eng.id, id);
  if (!found || found.doc.status !== 'draft') notFound();
  const { doc, record: r } = found;
  const kind = kindOf(r);
  const finder = isFeatureOn(eng, 'addressFinder');
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={kind === 'landlord' ? 'Landlord and property' : 'Customer and property'} sub={doc.number} back={{ href: `/inbox/certificates/${id}`, label: doc.number }} />
      <form action={detailsAction.bind(null, id)} className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <Text name="landlordName" label={kind === 'landlord' ? 'Landlord or agent name' : kind === 'homeowner' ? 'Homeowner name' : 'Customer name'} value={r.landlordName} autoComplete="off" />
        {kind === 'landlord' && <Text name="ownerName" label="Landlord’s name, if an agent is your customer (optional)" value={r.ownerName ?? ''} autoComplete="off" />}
        <Text name="phone" label="Their mobile (to text the record)" value={formatPhone(doc.customerPhone)} inputMode="tel" />
        <Text name="email" label="Their email (optional)" value={doc.customerEmail ?? ''} type="email" />
        {kind === 'landlord' && <div className={box}><AddressBoxes prefix="ll_" legend="Landlord or agent address" value={r.landlordAddressParts ?? { line1: r.landlordAddress }} finder={finder} /></div>}
        <div className={box}><AddressBoxes prefix="pr_" legend="Property address" value={r.propertyAddressParts ?? { line1: r.propertyAddress }} finder={finder} /></div>
        {kind === 'landlord' && (
          <fieldset className={`${box} space-y-3`}>
            <legend className="sr-only">Who’s living there?</legend>
            <p className="font-cond text-[20px] font-semibold" aria-hidden>Who’s living there?</p>
            <Text name="tenantName" label="Tenant name" value={r.tenantName ?? ''} autoComplete="off" />
            <Text name="tenantPhone" label="Tenant mobile (to text them a copy)" value={formatPhone(r.tenantPhone)} inputMode="tel" autoComplete="off" />
          </fieldset>
        )}
        {kind !== 'service' && <Text name="ref" label="Your job ref (optional)" value={r.ref ?? ''} autoComplete="off" />}
        <DateWithShortcuts name="checkDate" label={kind === 'service' ? 'Date of the service' : 'Date of the check'} value={r.checkDate} />
        {kind !== 'landlord' && <Text name="nextDue" label={kind === 'service' ? 'Next service due (optional)' : 'Next check due (optional)'} value={r.nextDue ?? ''} type="date" />}
        <button className={`${bigBtn} bg-van text-white`}>Save</button>
      </form>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
