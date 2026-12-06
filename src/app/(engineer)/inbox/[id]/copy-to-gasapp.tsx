'use client';

import { useRef, useState } from 'react';

/** Copies the customer's details for pasting into GasApp (or other text for another app). Falls back to a text box to long-press-copy. */
export default function CopyToGasApp({ text, label = 'Copy to GasApp', app = 'GasApp' }: { text: string; label?: string; app?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const box = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = false;
    }
    if (ok) {
      setState('copied');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setState('idle'), 3000);
    } else {
      setState('manual');
      setTimeout(() => { box.current?.focus(); box.current?.select(); }, 0);
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={copy} aria-live="polite" className="min-h-[52px] w-full rounded-[12px] border-2 border-van bg-white px-4 text-[17px] font-bold text-van">
        {state === 'copied' ? `✓ Copied – paste into ${app}` : label}
      </button>
      {state === 'manual' && (
        <div>
          <p className="text-[15px] text-van-2">Couldn’t copy automatically. Press and hold the text below, choose Copy, then paste into {app}.</p>
          <textarea ref={box} readOnly value={text} rows={Math.min(10, text.split('\n').length + 1)} className="mt-1 w-full rounded-[12px] border border-steel bg-white p-2 text-base" />
        </div>
      )}
    </div>
  );
}
