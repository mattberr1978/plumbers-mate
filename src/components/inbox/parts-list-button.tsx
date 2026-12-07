'use client';

import { useState } from 'react';

/**
 * L3: send the parts list to the merchant. On a phone the share sheet opens (WhatsApp, text, email…). Elsewhere the
 * list shows here with Copy, Text and Email buttons.
 */
export function PartsListButton({ text, subject }: { text: string; subject: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  async function send() {
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: subject, text }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    setOpen(true);
  }

  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  }

  const btn = 'flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel bg-white font-bold';
  return (
    <div className="mt-3">
      <button type="button" onClick={send} className="flex min-h-14 w-full items-center justify-center rounded-[12px] border-2 border-van bg-white text-[17px] font-bold text-van" data-testid="send-parts-list">Send parts list</button>
      {open && (
        <div className="mt-2 rounded-[12px] border-2 border-steel bg-white p-3" data-testid="parts-list">
          <p className="text-[15px] whitespace-pre-wrap" data-testid="parts-list-text">{text}</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <button type="button" onClick={copy} className={btn}>{copied ? 'Copied' : 'Copy'}</button>
            <a href={`sms:?&body=${encodeURIComponent(text)}`} className={btn}>Text</a>
            <a href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`} className={btn}>Email</a>
          </div>
        </div>
      )}
    </div>
  );
}
