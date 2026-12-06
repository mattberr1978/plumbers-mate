'use client';

import { useEffect, useState } from 'react';
import { CallButton } from '@/components/site/buttons';

/** Phone bottom bar: Call + Message. After a send, only Call is left (Message would just scroll back to the thank-you). */
export default function MobileBar({ first, callHref, number }: { first: string; callHref: string; number: string }) {
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const on = () => setSent(true);
    window.addEventListener('enquiry-sent', on);
    return () => window.removeEventListener('enquiry-sent', on);
  }, []);
  return (
    <div data-testid="site-mobile-bar" className={`fixed inset-x-0 bottom-0 z-30 grid gap-2 border-t border-line bg-cream/95 p-3 backdrop-blur md:hidden ${sent ? 'grid-cols-1' : 'grid-cols-2'}`}>
      <CallButton number={number} href={callHref} size="sm" className="w-full" />
      {!sent && <a href="#enquiry" className="inline-flex min-h-11 items-center justify-center rounded-md border-[1.5px] border-ink font-semibold text-ink focus:outline-none focus-visible:ring-[3px] focus-visible:ring-accent focus-visible:ring-offset-2">Message {first}</a>}
    </div>
  );
}
