'use client';

import { useEffect, useRef, useState } from 'react';

type Props = {
  /** Confirmation text with {day} and {slot} still to fill, or null if no mobile to text. */
  template: string | null;
  who: string;
  timeLabels: Record<string, string>;
  changing: boolean;
};

/** Shows the customer's text before booking, and a button that repeats the choice. Reads the surrounding form. */
/** "Wed 2 Dec" – same wording as the server's dayLabel. */
function dayLabel(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export default function BookSummary({ template, who, timeLabels, changing }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<{ day: string | null; slot: string | null }>({ day: null, slot: null });

  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const later = form.querySelector<HTMLInputElement>('input[name=laterDate]');
    const read = (ev?: Event) => {
      // A tile and a later date can't both be chosen: picking one clears the other.
      const t = ev?.target as HTMLInputElement | null;
      if (t?.name === 'date' && later) later.value = '';
      if (t?.name === 'laterDate' && t.value) form.querySelectorAll<HTMLInputElement>('input[name=date]').forEach((r) => { r.checked = false; });
      const f = new FormData(form);
      const date = ((f.get('laterDate') as string | null) || (f.get('date') as string | null)) ?? null;
      const slot = f.get('slot') as string | null;
      const time = f.get('time') as string | null;
      setPick({ day: date ? dayLabel(date) : null, slot: slot === 'exact' ? (time ? timeLabels[time] ?? null : null) : slot === 'allday' ? 'all day' : slot });
    };
    read();
    form.addEventListener('change', read);
    return () => form.removeEventListener('change', read);
  }, [timeLabels]);

  const when = pick.day && pick.slot ? `${pick.day}, ${pick.slot}` : null;
  const verb = changing ? 'Save the change' : 'Confirm booking';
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
          <button className="flex h-[58px] w-full items-center justify-center rounded-[14px] bg-van px-3 text-[19px] font-bold text-white" data-testid="confirm-booking">
            {verb}{when ? <span className="font-normal">&nbsp;– {when}</span> : null}
          </button>
        </div>
      </div>
    </div>
  );
}
