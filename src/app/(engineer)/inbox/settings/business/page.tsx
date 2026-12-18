import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { businessFormValues } from '@/server/business';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, moreHub } from '@/components/inbox/tabs';
import { BusinessForm } from './form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Business details' };

export default async function BusinessPage() {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const initial = await businessFormValues(await getDb(), eng);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Business details" sub="Printed at the top of every certificate and invoice" back={moreHub(eng)} />
      <div className="px-[18px] pt-4"><BusinessForm initial={initial} finder={isFeatureOn(eng, 'addressFinder')} accountant={isFeatureOn(eng, 'accountantExport')} /></div>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
