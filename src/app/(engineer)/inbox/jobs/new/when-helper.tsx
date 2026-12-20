'use client';

import { useEffect, useRef, useState } from 'react';
import type { BookingSlot } from '@/domain/booking';
import { jobKind, pickText, whenWarnings, type DayTimes } from '@/domain/new-job';

/**
 * Reads the New job form as Gary fills it in: picks All day for an install, ticks "Pick a date" when a date is chosen,
 * shows clash / outside-hours warnings (never a block) and puts the choice on the Save button.
 */
export default function WhenHelper({ booked, workdays, children }: { booked: DayTimes[]; workdays: number[]; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ warnings: string[]; when: string | null; later: boolean }>({ warnings: [], when: null, later: false });

  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const read = (ev?: Event) => {
      const t = ev?.target as HTMLInputElement | null;
      if (t?.name === 'kind' && t.value === 'install') {
        const all = form.querySelector<HTMLInputElement>('input[name=slot][value=allday]');
        if (all) all.checked = true;
      }
      if (t?.name === 'pickDate' && t.value) {
        const pick = form.querySelector<HTMLInputElement>('input[name=day][value=pick]');
        if (pick) pick.checked = true;
      }
      if (t?.name === 'time') {
        const exact = form.querySelector<HTMLInputElement>('input[name=slot][value=exact]');
        if (exact) exact.checked = true;
      }
      const f = new FormData(form);
      const day = f.get('day') as string | null;
      const date = day === 'pick' ? (f.get('pickDate') as string | null) : day;
      const slot = f.get('slot') as BookingSlot | null;
      const time = f.get('time') as string | null;
      const kind = jobKind(f.get('kind'));
      if (day === 'later') return setState({ warnings: [], when: null, later: true });
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !slot) return setState({ warnings: [], when: null, later: false });
      setState({ warnings: whenWarnings({ date, slot, time, minutes: kind?.minutes ?? 60 }, workdays, booked), when: pickText(date, slot, time), later: false });
    };
    read();
    form.addEventListener('change', read);
    return () => form.removeEventListener('change', read);
  }, [booked, workdays]);

  return (
    <div ref={ref}>
      {state.warnings.length > 0 && (
        <ul className="mt-2 space-y-1" data-testid="when-warnings" aria-live="polite">
          {state.warnings.map((w) => <li key={w} className="border-l-4 border-ochre py-1 pl-3 text-[15.5px] font-bold text-ochre-ink">{w} – you can still save it.</li>)}
        </ul>
      )}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-steel bg-white">
        <div className="mx-auto max-w-lg px-4 pt-3 pb-[max(env(safe-area-inset-bottom),18px)]">
          {children}
          <button className="flex h-[58px] w-full items-center justify-center rounded-[14px] bg-van px-3 text-[19px] font-bold text-white">
            {state.later ? <>Save<span className="font-normal">&nbsp;– to sort later</span></> : state.when ? <>Confirm booking<span className="font-normal">&nbsp;– {state.when}</span></> : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
