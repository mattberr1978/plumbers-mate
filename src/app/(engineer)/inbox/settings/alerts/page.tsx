import { hoursFormFrom } from '@/server/settings';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { AlertsFormView } from '../form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Alerts and texts' };

export default async function AlertsPage() {
  const eng = await requireEngineer();
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Alerts and texts" sub="How long your phone rings, and which texts you get" back={{ href: '/inbox/more', label: 'Settings' }} />
      <div className="px-[18px] pt-4">
        <AlertsFormView initial={hoursFormFrom(eng.settings)} showBigJob={isFeatureOn(eng, 'bigJobAlert')} showReview={isFeatureOn(eng, 'reviewRequest')} />
      </div>
      <AppTabs eng={eng} active="settings" />
    </main>
  );
}
