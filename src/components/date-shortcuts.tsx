'use client';

import { useRef } from 'react';

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';

/** London date (YYYY-MM-DD) for today, or `back` days ago. */
function londonDay(back = 0) {
  const d = new Date(Date.now() - back * 86_400_000);
  return d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
}

/** A date box with Today and Yesterday buttons. */
export function DateWithShortcuts({ name, label, value }: { name: string; label: string; value?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const set = (back: number) => { if (ref.current) ref.current.value = londonDay(back); };
  return (
    <div>
      <label className="block"><span className="font-semibold">{label}</span><input ref={ref} type="date" name={name} defaultValue={value ?? ''} className={input} /></label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => set(0)} className="min-h-12 rounded-[12px] border-2 border-steel bg-white font-bold">Today</button>
        <button type="button" onClick={() => set(1)} className="min-h-12 rounded-[12px] border-2 border-steel bg-white font-bold">Yesterday</button>
      </div>
    </div>
  );
}
