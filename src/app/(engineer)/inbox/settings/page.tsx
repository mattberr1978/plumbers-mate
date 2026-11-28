import Link from 'next/link';
import { toZonedTime } from 'date-fns-tz';
import { hoursFormFrom } from '@/server/settings';
import { requireEngineer } from '@/server/session';
import { AwayFormView, HoursFormView } from './form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Working hours' };

export default async function SettingsPage() {
  const eng = await requireEngineer();
  const z = toZonedTime(new Date(Date.now() + 86400000), 'Europe/London');
  const tomorrow = `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`;
  return (
    <main className="mx-auto min-h-dvh max-w-lg bg-slate-50 pb-10">
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-slate-900 px-4 py-3 text-white">
        <Link href="/inbox" className="text-2xl" aria-label="Back to inbox">←</Link>
        <h1 className="text-lg font-bold">Working hours</h1>
      </header>
      <div className="space-y-6 p-4">
        <AwayFormView current={eng.settings.away?.until ?? null} minDate={tomorrow} />
        <HoursFormView initial={hoursFormFrom(eng.settings)} />
      </div>
    </main>
  );
}
