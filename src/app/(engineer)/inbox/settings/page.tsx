import Link from 'next/link';
import { toZonedTime } from 'date-fns-tz';
import { PRESETS, currentPreset } from '@/domain/availability';
import { hoursFormFrom } from '@/server/settings';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AwayFormView, HoursFormView } from './form';
import { presetAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hours' };

/** The next four weeks as UK-style choices ("Mon 7 Dec"), starting tomorrow. */
function backOnOptions(now = new Date()) {
  const z = toZonedTime(now, 'Europe/London');
  return Array.from({ length: 28 }, (_, i) => {
    const d = new Date(Date.UTC(z.getFullYear(), z.getMonth(), z.getDate() + i + 1));
    return {
      value: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }),
    };
  });
}

export default async function SettingsPage() {
  const eng = await requireEngineer();
  const preset = currentPreset(eng.settings);
  return (
    <main className="mx-auto min-h-dvh max-w-lg bg-slate-50 pb-10">
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-slate-900 px-4 py-3 text-white">
        <Link href="/inbox" className="text-2xl" aria-label="Back to inbox">←</Link>
        <h1 className="text-lg font-bold">Hours</h1>
      </header>
      <div className="space-y-6 p-4">
        <section className="space-y-2">
          <h2 className="text-lg font-bold">When should calls ring you?</h2>
          <p className="text-sm text-slate-600">Any other time, the answerphone takes a message and texts them when you’ll call back.</p>
          {PRESETS.map((p) => (
            <form key={p.id} action={presetAction.bind(null, p.id)}>
              <button className={`flex min-h-14 w-full items-center justify-between rounded-xl border-2 px-4 text-left font-semibold ${preset === p.id ? 'border-slate-900 bg-white' : 'border-transparent bg-white'}`}>
                {p.label}
                {preset === p.id && <span aria-label="selected">✓</span>}
              </button>
            </form>
          ))}
          <details className="rounded-xl bg-white" open={!preset}>
            <summary className="flex min-h-14 cursor-pointer items-center px-4 font-semibold">{preset ? 'Custom…' : 'Custom ✓'}</summary>
            <div className="border-t p-3"><HoursFormView initial={hoursFormFrom(eng.settings)} showBigJob={isFeatureOn(eng, 'bigJobAlert')} showReview={isFeatureOn(eng, 'reviewRequest')} /></div>
          </details>
        </section>
        <AwayFormView current={eng.settings.away?.until ?? null} options={backOnOptions()} />
      </div>
    </main>
  );
}
