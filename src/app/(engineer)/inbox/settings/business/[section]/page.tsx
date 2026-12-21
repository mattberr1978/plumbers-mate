import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { businessFormValues, businessSection } from '@/server/business';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { BusinessSectionForm } from '../form';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  return { title: businessSection((await params).section)?.title ?? 'Business details' };
}

/** UX3: one short section of Business details, back to the checklist. */
export default async function BusinessSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const s = businessSection((await params).section);
  if (!s) notFound();
  const initial = await businessFormValues(await getDb(), eng);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={s.title} back={{ href: '/inbox/settings/business', label: 'Business details' }} />
      <div className="px-[18px] pt-4"><BusinessSectionForm section={s.key} initial={initial} finder={isFeatureOn(eng, 'addressFinder')} accountant={isFeatureOn(eng, 'accountantExport')} /></div>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
