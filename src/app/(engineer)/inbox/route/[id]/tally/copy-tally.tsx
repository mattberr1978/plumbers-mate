'use client';

import { useEffect, useRef, useState } from 'react';
import { primaryBtn, secondaryBtn } from '@/components/ui/grouped';

/**
 * Copy for the portal, Share and the spreadsheet. If the phone won't let us copy, the text opens ready selected.
 * Share uses the phone's share sheet, or an email where there isn't one.
 */
export function CopyTally({ text, title, csvHref }: { text: string; title: string; csvHref: string }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (failed) { box.current?.focus(); box.current?.select(); } }, [failed]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true); setFailed(false);
    } catch { setOpen(true); setFailed(true); }
  }

  async function share() {
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title, text }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`;
  }

  return (
    <div className="mx-4 mt-4">
      <button type="button" onClick={copy} className={`${primaryBtn} min-h-[60px]`} data-testid="copy-portal">{copied ? 'Copied ✓ Now paste it in the portal' : 'Copy for the portal'}</button>
      <span role="status" className="sr-only">{copied ? 'Copied' : ''}</span>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <button type="button" onClick={share} className={`${secondaryBtn} bg-white`}>Share</button>
        <a href={csvHref} className={`${secondaryBtn} bg-white`} data-testid="tally-csv">Spreadsheet</a>
      </div>
      <details className="group mt-1" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="portal-preview">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center text-[15px] font-semibold text-cold-ink [&::-webkit-details-marker]:hidden">{open ? 'Hide the text' : 'See what gets copied'}</summary>
        {failed && <p role="alert" className="pb-2 text-[15px] text-van">Your phone didn’t let us copy it. Press and hold the text, then tap Copy.</p>}
        <textarea ref={box} readOnly value={text} rows={12} aria-label="What gets copied" className="block w-full rounded-[12px] bg-white p-3 text-[15px]" />
      </details>
    </div>
  );
}
