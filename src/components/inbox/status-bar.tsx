import Link from 'next/link';
import type { Engineer } from '@/db/schema';
import { statusLabel } from '@/domain/availability';
import { endAwayAction, overrideAction } from '@/app/(engineer)/inbox/settings/actions';

const TONE = { ringing: 'bg-green-100 text-green-900', answerphone: 'bg-amber-100 text-amber-950', away: 'bg-sky-100 text-sky-950' };
const DOT = { ringing: 'bg-green-600', answerphone: 'bg-amber-500', away: 'bg-sky-600' };

export default function StatusBar({ eng, now }: { eng: Engineer; now: Date }) {
  const { text, tone } = statusLabel(now, eng.settings);
  const override = eng.settings.override && new Date(eng.settings.override.until) > now ? eng.settings.override.mode : null;
  const away = tone === 'away';
  const btn = 'min-h-11 flex-1 rounded-lg border border-black/10 bg-white/70 px-3 text-sm font-semibold';
  return (
    <section aria-label="Your calls" className={`space-y-2 px-4 py-3 ${TONE[tone]}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold" data-testid="call-status"><span className={`size-2.5 rounded-full ${DOT[tone]}`} aria-hidden="true" />{text}</p>
        <Link href="/inbox/settings" className="shrink-0 text-sm underline">Hours</Link>
      </div>
      <div className="flex gap-2">
        {away ? (
          <form action={endAwayAction} className="flex-1"><button className={`${btn} w-full`}>I’m back – end away</button></form>
        ) : (
          <>
            {override !== 'free' && <form action={overrideAction.bind(null, 'free')} className="flex-1"><button className={`${btn} w-full`}>I’m free now</button></form>}
            {override !== 'busy' && <form action={overrideAction.bind(null, 'busy')} className="flex-1"><button className={`${btn} w-full`}>I’m busy</button></form>}
            {override && <form action={overrideAction.bind(null, 'normal')} className="flex-1"><button className={`${btn} w-full`}>Back to my hours</button></form>}
          </>
        )}
      </div>
    </section>
  );
}
