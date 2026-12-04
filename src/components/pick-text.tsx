'use client';

import { useRef } from 'react';

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';

/** A text box with big tap-to-pick buttons underneath. Tapping one fills the box; anything else can still be typed. */
export function PickText({ name, label, value, options }: { name: string; label: string; value?: string; options: string[] }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <label className="block"><span className="font-semibold">{label}</span><input ref={ref} name={name} defaultValue={value ?? ''} className={input} autoComplete="off" /></label>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o} type="button" onClick={() => { if (ref.current) ref.current.value = o; }} className="min-h-11 rounded-full border-2 border-steel bg-white px-3.5 text-[15px] font-semibold active:bg-van active:text-white">{o}</button>
        ))}
      </div>
    </div>
  );
}
