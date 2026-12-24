'use client';

import { useState } from 'react';

/** iPhones won't dial these codes from a link: tap the row to copy the code, then paste it into the keypad. */
export function CopyCode({ code, title }: { code: string; title: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <button type="button" onClick={copy} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-enamel">
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] leading-snug font-semibold text-van">{title}</span>
        <span className="block text-[15px] leading-snug text-dim select-all">{code}</span>
      </span>
      <span role="status" className={`shrink-0 text-[17px] font-semibold ${copied ? 'text-go' : 'text-cold-ink'}`}>{copied ? 'Copied ✓' : copied === false ? 'Type it in' : 'Copy'}</span>
    </button>
  );
}
