import type { Engineer } from '@/db/schema';
import { answerphoneToggle, statusLabel } from '@/domain/availability';
import { endAwayAction, overrideAction } from '@/app/(engineer)/inbox/settings/actions';

/** The answerphone switch: says what's happening and flips it (until midnight). Sits in the slate header or on Hours. */
export default function StatusBar({ eng, now, variant = 'header' }: { eng: Engineer; now: Date; variant?: 'header' | 'card' | 'compact' }) {
  const { text, tone } = statusLabel(now, eng.settings);
  const { answerphoneOn, nextMode } = answerphoneToggle(now, eng.settings);
  const away = tone === 'away';
  if (variant === 'compact') {
    // N2: just the switch and a word, on the right of the Inbox header (no separate card).
    return (
      <section aria-label="Your calls" className="flex shrink-0 items-center gap-2 text-white">
        <span className="max-w-[84px] text-right text-[13px] leading-tight font-bold" data-testid="call-status-short">{away ? 'Away' : answerphoneOn ? 'Answerphone on' : 'Calls ring you'}</span>
        {away ? (
          <form action={endAwayAction}><button className="min-h-11 rounded-[12px] bg-white px-3 font-bold text-van">I’m back</button></form>
        ) : (
          <form action={overrideAction.bind(null, nextMode)}>
            <button role="switch" aria-checked={answerphoneOn} aria-label="Answerphone" className={`relative h-[34px] w-[62px] rounded-full transition-colors ${answerphoneOn ? 'bg-ochre' : 'bg-go'}`}>
              <span className={`absolute top-[3px] size-7 rounded-full bg-white transition-all ${answerphoneOn ? 'right-[3px]' : 'left-[3px]'}`} />
            </button>
          </form>
        )}
      </section>
    );
  }
  const card = variant === 'card';
  return (
    <section aria-label="Your calls" className={card ? 'flex items-center justify-between gap-3 rounded-[16px] bg-white p-4' : 'mt-3.5 flex items-center justify-between gap-3 rounded-[14px] bg-van-2 px-3.5 py-3 text-white'}>
      <div className="min-w-0">
        <p className={card ? 'font-cond text-[26px] leading-none font-bold' : 'text-[17px] font-bold'}>{away ? 'Away' : answerphoneOn ? 'Answerphone on' : 'Calls ring you'}</p>
        <p className={`mt-1 text-sm ${card ? 'text-dim' : 'text-van-mute'}`} data-testid="call-status">{text}</p>
      </div>
      {away ? (
        <form action={endAwayAction}><button className={`min-h-12 shrink-0 rounded-[12px] px-4 font-bold ${card ? 'bg-van text-white' : 'bg-white text-van'}`}>I’m back</button></form>
      ) : (
        <form action={overrideAction.bind(null, nextMode)} className="shrink-0">
          <button role="switch" aria-checked={answerphoneOn} aria-label="Answerphone" className={`relative h-[34px] w-[62px] rounded-full transition-colors ${answerphoneOn ? 'bg-ochre' : 'bg-go'}`}>
            <span className={`absolute top-[3px] size-7 rounded-full bg-white transition-all ${answerphoneOn ? 'right-[3px]' : 'left-[3px]'}`} />
          </button>
        </form>
      )}
    </section>
  );
}
