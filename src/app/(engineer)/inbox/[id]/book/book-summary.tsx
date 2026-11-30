'use client';

import { useEffect, useRef, useState } from 'react';

type Props = {
  /** Confirmation text with {day} and {slot} still to fill, or null if no mobile to text. */
  template: string | null;
  who: string;
  dayLabels: Record<string, string>;
  timeLabels: Record<string, string>;
  changing: boolean;
};

/** Shows the customer's text before booking, and a button that repeats the choice. Reads the surrounding form. */
export default function BookSummary({ template, who, dayLabels, timeLabels, changing }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<{ day: string | null; slot: string | null }>({ day: null, slot: null });

  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const read = () => {
      const f = new FormData(form);
      const date = f.get('date') as string | null;
      const slot = f.get('slot') as string | null;
      const time = f.get('time') as string | null;
      setPick({ day: date ? dayLabels[date] ?? null : null, slot: slot === 'exact' ? (time ? timeLabels[time] ?? null : null) : slot });
    };
    read();
    form.addEventListener('change', read);
    return () => form.removeEventListener('change', read);
  }, [dayLabels, timeLabels]);

  const when = pick.day && pick.slot ? `${pick.day}, ${pick.slot}` : null;
  const verb = changing ? 'Save the change' : 'Book it';
  return (
    <div ref={ref}>
      <div className="rounded-[12px] bg-[#e8ecee] px-3.5 py-3 text-[15px] leading-[1.45]">
        {template ? (
          <>
            <b className="mb-0.5 block text-sm text-dim">{who} gets this text</b>
            {when ? template.replace('{day}', pick.day!).replace('{slot}', pick.slot!) : 'Pick a day and a time to see it.'}
          </>
        ) : (
          'There’s no mobile number to text, so nothing will be sent.'
        )}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-steel bg-white">
        <div className="mx-auto max-w-lg px-4 pt-3 pb-[max(env(safe-area-inset-bottom),18px)]">
          <button className="flex h-[58px] w-full items-center justify-center rounded-[14px] bg-van px-3 text-[19px] font-bold text-white">
            {verb}{when ? <span className="font-normal">&nbsp;– {when}</span> : null}
          </button>
        </div>
      </div>
    </div>
  );
}
