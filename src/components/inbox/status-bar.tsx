import Link from 'next/link';
import type { Engineer } from '@/db/schema';
import { answerphoneToggle, statusLabel } from '@/domain/availability';
import { endAwayAction, overrideAction } from '@/app/(engineer)/inbox/settings/actions';

const TONE = { ringing: 'bg-green-100 text-green-900', answerphone: 'bg-amber-100 text-amber-950', away: 'bg-sky-100 text-sky-950' };

/** One line and one switch: is the answerphone on, and flip it (until midnight). */
export default function StatusBar({ eng, now }: { eng: Engineer; now: Date }) {
  const { text, tone } = statusLabel(now, eng.settings);
  const { answerphoneOn, nextMode } = answerphoneToggle(now, eng.settings);
  const away = tone === 'away';
  return (
    <section aria-label="Your calls" className={`flex items-center gap-3 px-4 py-3 ${TONE[tone]}`}>
      <div className="min-w-0 flex-1">
        <p className="font-bold">{away ? 'Away' : answerphoneOn ? 'Answerphone on' : 'Calls ring you'}</p>
        <p className="truncate text-sm" data-testid="call-status">{text}</p>
      </div>
      {away ? (
        <form action={endAwayAction}><button className="min-h-12 rounded-full bg-white px-4 font-semibold shadow-sm">I’m back</button></form>
      ) : (
        <form action={overrideAction.bind(null, nextMode)}>
          <button role="switch" aria-checked={answerphoneOn} aria-label="Answerphone" className={`relative h-9 w-16 rounded-full transition-colors ${answerphoneOn ? 'bg-amber-500' : 'bg-green-600'}`}>
            <span className={`absolute top-1 size-7 rounded-full bg-white shadow transition-all ${answerphoneOn ? 'right-1' : 'left-1'}`} />
          </button>
        </form>
      )}
      <Link href="/inbox/settings" className="shrink-0 text-sm underline">Hours</Link>
    </section>
  );
}
