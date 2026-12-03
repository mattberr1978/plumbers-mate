import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { kindOf } from '@/domain/gsr';
import { getRecord } from '@/server/certificates';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { detailsAction } from '../../actions';
import { Text, bigBtn } from '../../fields';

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
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={kind === 'landlord' ? 'Landlord and property' : 'Customer and property'} sub={doc.number} back={{ href: `/inbox/certificates/${id}`, label: 'Record' }} />
      <form action={detailsAction.bind(null, id)} className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <Text name="landlordName" label={kind === 'landlord' ? 'Landlord or agent name' : kind === 'homeowner' ? 'Homeowner name' : 'Customer name'} value={r.landlordName} autoComplete="off" />
        {kind === 'landlord' ? <Text name="landlordAddress" label="Landlord or agent address" value={r.landlordAddress} /> : <input type="hidden" name="landlordAddress" value={r.landlordAddress} />}
        <Text name="phone" label="Their mobile (to text the record)" value={doc.customerPhone ?? ''} inputMode="tel" />
        <Text name="email" label="Their email (optional)" value={doc.customerEmail ?? ''} type="email" />
        <Text name="propertyAddress" label="Property address" value={r.propertyAddress} />
        {kind !== 'service' && (
          <>
            <Text name="siteName" label={kind === 'landlord' ? 'Occupier or tenant name (optional)' : 'Occupier name, if not the homeowner (optional)'} value={r.siteName ?? ''} autoComplete="off" />
            <Text name="sitePhone" label={kind === 'landlord' ? 'Occupier or tenant contact number (optional)' : 'Occupier contact number (optional)'} value={r.sitePhone ?? ''} inputMode="tel" />
            <Text name="ref" label="Your job ref (optional)" value={r.ref ?? ''} autoComplete="off" />
          </>
        )}
        <Text name="checkDate" label={kind === 'service' ? 'Date of the service' : 'Date of the check'} value={r.checkDate} type="date" />
        {kind !== 'landlord' && <Text name="nextDue" label={kind === 'service' ? 'Next service due (optional)' : 'Next check due (optional)'} value={r.nextDue ?? ''} type="date" />}
        <button className={`${bigBtn} bg-van text-white`}>Save</button>
      </form>
      <AppTabs eng={eng} active="hours" />
    </main>
  );
}
