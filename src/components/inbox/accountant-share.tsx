'use client';

import { useEffect, useRef, useState } from 'react';

/** X1: the email app's link – to the accountant, with the subject and message filled in. */
export function accountantMailto(to: string, subject: string, text: string): string {
  return `mailto:${to ? encodeURIComponent(to).replace(/%40/g, '@') : ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${text}\n\n(Spreadsheet and summary attached.)`)}`;
}

/**
 * X1: send the spreadsheet and summary. Where the phone can share files, its share sheet opens with both attached (email,
 * WhatsApp…). Elsewhere both files download and the email app opens to the accountant with the message filled in.
 */
export function AccountantShare({ period, csvName, pdfName, title, text, to }: { period: string; csvName: string; pdfName: string; title: string; text: string; to: string }) {
  const files = useRef<File[]>([]);
  const [canFiles, setCanFiles] = useState(false);
  const [error, setError] = useState('');

  // Fetch both files ahead of the tap: the share sheet must open straight from the tap.
  useEffect(() => {
    let live = true;
    const get = (kind: 'csv' | 'pdf', name: string, type: string) =>
      fetch(`/inbox/invoices/accountant/${kind}?period=${encodeURIComponent(period)}`).then((r) => r.blob()).then((b) => new File([b], name, { type }));
    Promise.all([get('csv', csvName, 'text/csv'), get('pdf', pdfName, 'application/pdf')]).then((f) => {
      if (!live) return;
      files.current = f;
      setCanFiles(typeof navigator.canShare === 'function' && navigator.canShare({ files: f }));
    }).catch(() => {});
    return () => { live = false; };
  }, [period, csvName, pdfName]);

  async function send() {
    setError('');
    try {
      if (canFiles) {
        try { await navigator.share({ files: files.current, title, text }); }
        catch (e) { if ((e as Error).name !== 'AbortError') throw e; }
        return;
      }
      for (const f of files.current) {
        const url = URL.createObjectURL(f);
        const a = document.createElement('a');
        a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      window.location.href = accountantMailto(to, title, text);
    } catch { setError('It didn’t work. Please try again, or use the download buttons.'); }
  }

  return (
    <div>
      <button type="button" onClick={send} data-testid="accountant-send" data-mode={canFiles ? 'files' : 'email'} data-mailto={accountantMailto(to, title, text)} className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">Send to my accountant</button>
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-alarm">{error}</p>}
    </div>
  );
}
