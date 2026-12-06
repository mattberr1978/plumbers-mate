'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { mailtoLink } from '@/domain/share';

type Result = { ok: boolean; url?: string; error?: string };

/**
 * D2: Share the PDF from the phone. Where the phone can share files, its share sheet opens with the PDF attached.
 * Elsewhere the email app opens with the message and private link, and the PDF downloads to drag in.
 */
export function ShareButton({ id, fileName, title, text, email, done }: { id: string; fileName: string; title: string; text: string; email: string | null; done: (id: string) => Promise<Result> }) {
  const router = useRouter();
  const file = useRef<File | null>(null);
  const [canFiles, setCanFiles] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Fetch the PDF ahead of the tap: the share sheet must open straight from the tap, with no waiting in between.
  useEffect(() => {
    let live = true;
    fetch(`/inbox/documents/${id}/pdf`).then((r) => r.blob()).then((b) => {
      if (!live) return;
      const f = new File([b], fileName, { type: 'application/pdf' });
      file.current = f;
      setCanFiles(typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] }));
    }).catch(() => {});
    return () => { live = false; };
  }, [id, fileName]);

  async function share() {
    setError(''); setBusy(true);
    try {
      if (canFiles && file.current) {
        try { await navigator.share({ files: [file.current], title, text }); }
        catch (e) { if ((e as Error).name === 'AbortError') return; throw e; }
        await done(id);
      } else {
        const r = await done(id);
        if (!r.ok || !r.url) { setError(r.error ?? 'It didn’t work. Please try again.'); return; }
        const a = document.createElement('a');
        // A blob keeps our file name (the server's own name would win for a plain link).
        const blobUrl = file.current ? URL.createObjectURL(file.current) : `/inbox/documents/${id}/pdf`;
        a.href = blobUrl; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
        if (file.current) setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
        window.location.href = mailtoLink(email, title, text, r.url);
      }
      router.refresh();
    } catch { setError('It didn’t work. Please try again.'); }
    finally { setBusy(false); }
  }

  return (
    <div>
      <button type="button" onClick={share} disabled={busy} data-testid="share-button" data-mode={canFiles ? 'files' : 'email'} className="flex min-h-14 w-full items-center justify-center rounded-[12px] border-2 border-van bg-white text-[17px] font-bold text-van disabled:opacity-60">Share</button>
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-alarm">{error}</p>}
    </div>
  );
}
