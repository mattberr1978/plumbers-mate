import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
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
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Landlord and property" sub={doc.number} back={{ href: `/inbox/certificates/${id}`, label: 'Record' }} />
      <form action={detailsAction.bind(null, id)} className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <Text name="landlordName" label="Landlord or agent name" value={r.landlordName} autoComplete="off" />
        <Text name="landlordAddress" label="Landlord or agent address" value={r.landlordAddress} />
        <Text name="phone" label="Their mobile (to text the record)" value={doc.customerPhone ?? ''} inputMode="tel" />
        <Text name="email" label="Their email (optional)" value={doc.customerEmail ?? ''} type="email" />
        <Text name="propertyAddress" label="Property address" value={r.propertyAddress} />
        <Text name="checkDate" label="Date of the check" value={r.checkDate} type="date" />
        <button className={`${bigBtn} bg-van text-white`}>Save</button>
      </form>
      <AppTabs eng={eng} active="hours" />
    </main>
  );
}
