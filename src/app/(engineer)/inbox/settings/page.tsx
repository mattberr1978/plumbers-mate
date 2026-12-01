import Link from 'next/link';
import { toZonedTime } from 'date-fns-tz';
import { PRESETS, currentPreset } from '@/domain/availability';
import { hoursFormFrom } from '@/server/settings';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AwayFormView, HoursFormView } from './form';
import { presetAction } from './actions';
import StatusBar from '@/components/inbox/status-bar';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';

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
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Hours" sub="When your phone rings, and when the answerphone takes over" />
      <div className="px-[18px] pt-4">
        <StatusBar eng={eng} now={new Date()} variant="card" />
        <section>
          <h2 className="mt-[22px] mb-1 font-cond text-[22px] font-semibold">When should calls ring you?</h2>
          <p className="mb-2.5 text-[15px] text-dim">Any other time, the answerphone takes a message and texts them when you’ll call back.</p>
          <div className="space-y-2">
            {PRESETS.map((p) => {
              const on = preset === p.id;
              return (
                <form key={p.id} action={presetAction.bind(null, p.id)}>
                  <button aria-pressed={on} className={`flex min-h-[60px] w-full items-center justify-between gap-3 rounded-[12px] border-2 bg-white px-4 py-3 text-left text-[17px] font-bold ${on ? 'border-van' : 'border-transparent'}`}>
                    {p.label}
                    <span aria-hidden className={`flex size-[26px] shrink-0 items-center justify-center rounded-full border-2 text-sm ${on ? 'border-van bg-van text-white' : 'border-steel text-transparent'}`}>{on ? '✓' : ''}</span>
                  </button>
                </form>
              );
            })}
            <details className="rounded-[12px] bg-white" open={!preset}>
              <summary className={`flex min-h-[60px] cursor-pointer items-center justify-between rounded-[12px] border-2 px-4 text-[17px] font-bold ${preset ? 'border-transparent' : 'border-van'}`}>
                <span>My own hours<span className="block text-[14.5px] font-normal text-dim">Pick days and times</span></span>
                {!preset && <span className="flex size-[26px] items-center justify-center rounded-full bg-van text-sm text-white">✓</span>}
              </summary>
              <div className="border-t border-steel p-3"><HoursFormView initial={hoursFormFrom(eng.settings)} showBigJob={isFeatureOn(eng, 'bigJobAlert')} showReview={isFeatureOn(eng, 'reviewRequest')} /></div>
            </details>
          </div>
        </section>
        {isFeatureOn(eng, 'paperwork') && (
          <section className="mt-[22px] space-y-2">
            <h2 className="font-cond text-[22px] font-semibold">Paperwork</h2>
            {[...(isFeatureOn(eng, 'certificates') ? [['/inbox/certificates', 'Gas safety records', 'Landlord certificates: fill in, sign, send']] : []), ['/inbox/settings/business', 'Business details', 'Your name, Gas Safe number and bank details'], ['/inbox/customers', 'Customers', 'People you work for, and their properties'], ['/inbox/documents', 'Documents', 'Certificates and invoices to text or email']].map(([href, title, sub]) => (
              <Link key={href} href={href} className="block min-h-[60px] rounded-[12px] bg-white px-4 py-3 text-[17px] font-bold">{title}<span className="block text-[14.5px] font-normal text-dim">{sub}</span></Link>
            ))}
            {isFeatureOn(eng, 'invoices') && <Link href="/inbox/invoices" className="block min-h-[60px] rounded-[12px] bg-white px-4 py-3 text-[17px] font-bold">Money<span className="block text-[14.5px] font-normal text-dim">Invoices: who owes you</span></Link>}
          </section>
        )}
        <div className="mt-[22px]"><AwayFormView current={eng.settings.away?.until ?? null} options={backOnOptions()} /></div>
      </div>
      <AppTabs eng={eng} active="hours" />
    </main>
  );
}
