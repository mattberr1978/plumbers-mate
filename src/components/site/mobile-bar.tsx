'use client';

import { useEffect, useState } from 'react';
import { CallButton, SecondaryButton } from '@/components/site/buttons';

/** Phone bottom bar: Call + Message, on navy like the van. After a send, only Call is left (Message would just scroll back to the thank-you). */
export default function MobileBar({ first, callHref, number }: { first: string; callHref: string; number: string }) {
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const on = () => setSent(true);
    window.addEventListener('enquiry-sent', on);
    return () => window.removeEventListener('enquiry-sent', on);
  }, []);
  return (
    <div data-testid="site-mobile-bar" className={`nb-dark fixed inset-x-0 bottom-0 z-30 grid gap-2 border-t-4 border-pipe bg-van p-3 md:hidden ${sent ? 'grid-cols-1' : 'grid-cols-2'}`}>
      <CallButton number={number} href={callHref} label="Call" size="sm" className="w-full" />
      {!sent && <SecondaryButton href="#enquiry" tone="outline" size="sm" className="w-full">Message {first}</SecondaryButton>}
    </div>
  );
}
