'use client';

import { useEffect, useRef, useState } from 'react';
import { primaryBtn } from '@/components/ui/grouped';
import { TextSwitch } from './pieces';
import { TEXT_ASKED } from './booking-ui';

type Props = {
  /** Confirmation text with {day} and {slot} still to fill, or null if no mobile to text. */
  template: string | null;
  who: string;
  timeLabels: Record<string, string>;
  changing: boolean;
};

/** "Wed 2 Dec" – same wording as the server's dayLabel. */
function dayLabel(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/**
 * The bar at the bottom of Book it: "Text them the booking" as a switch (with the text they'd get a tap away), then
 * Confirm booking, which repeats the choice. Reads the surrounding form.
 */
export default function BookSummary({ template, who, timeLabels, changing }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<{ day: string | null; slot: string | null }>({ day: null, slot: null });
  const [show, setShow] = useState(false);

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
    <div ref={ref} className="fixed inset-x-0 bottom-0 z-20 border-t border-steel/70 bg-white">
      <div className="mx-auto max-w-lg px-4 pt-2 pb-[max(env(safe-area-inset-bottom),16px)]">
        {template ? (
          <>
            <input type="hidden" name={TEXT_ASKED} value="1" />
            {show && (
              <p className="mb-2 rounded-[12px] bg-enamel px-4 py-2 text-[15px] leading-snug text-van" data-testid="book-text">
                <b className="block text-[13px] text-dim">{who} gets this text</b>
                {when ? template.replace('{day}', pick.day!).replace('{slot}', pick.slot!) : 'Pick a day and a time to see it.'}
              </p>
            )}
            <TextSwitch on extra={
              <button type="button" onClick={(ev) => { ev.preventDefault(); setShow((s) => !s); }} aria-expanded={show} className="text-[15px] text-cold-ink">{show ? 'Hide the text' : 'See the text'}</button>
            } />
          </>
        ) : (
          <p className="pb-2 text-[15px] text-dim">No mobile number, so no text will be sent.</p>
        )}
        <button className={primaryBtn} data-testid="confirm-booking">
          {verb}{when ? <span className="font-normal">&nbsp;– {when}</span> : null}
        </button>
      </div>
    </div>
  );
}
