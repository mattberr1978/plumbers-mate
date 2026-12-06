import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import type { Engineer } from '@/db/schema';
import { displayNumber } from '@/server/site';
import FlameMark from '@/components/site/flame-mark';
import { CallButton } from '@/components/site/buttons';

/** Shared top and bottom of every page of an engineer's website. */

export function GasEmergencyNote() {
  return (
    <div role="note" className="flex items-center justify-center gap-2 bg-[#fef2f2] px-4 py-2 text-center text-[15px] font-semibold text-[#991b1b]">
      <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
      <span>Smell gas? Call the National Gas Emergency number <a className="underline underline-offset-2" href="tel:08001119999">0800 111 999</a> now.</span>
    </div>
  );
}

/** `home` is '' on the home page (links stay on the page) or the home page's path on area pages. */
export function SiteHeader({ eng, call, first, home = '' }: { eng: Engineer; call: string; first: string; home?: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-cream/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
        <a href={home || '#top'} className="flex items-center gap-3">
          {eng.branding.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a small SVG; next/image adds nothing here
            <img src={eng.branding.logoUrl} alt={eng.businessName} width={162} height={44} className="h-11 w-[162px]" fetchPriority="high" />
          ) : (
            <>
              <FlameMark className="size-10" />
              <span className="font-display text-xl font-extrabold tracking-[-0.02em] text-ink">{eng.businessName}</span>
            </>
          )}
        </a>
        <nav aria-label="Main" className="hidden items-center gap-6 text-[15px] font-semibold text-ink md:flex">
          <a href={`${home}#services`} className="hover:text-primary">Services</a>
          <a href={`${home}#areas`} className="hover:text-primary">Areas</a>
          <a href="#enquiry" className="hover:text-primary">Message {first}</a>
        </nav>
        <span className="hidden sm:block"><CallButton number={eng.businessNumber} href={call} size="sm" /></span>
      </div>
    </header>
  );
}

export function SiteFooter({ eng, call }: { eng: Engineer; call: string }) {
  return (
    <footer className="bg-ink text-on-ink-muted">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 text-[15px] md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          {eng.branding.markUrl
            // eslint-disable-next-line @next/next/no-img-element -- a small SVG
            ? <img src={eng.branding.markUrl} alt="" width={32} height={32} loading="lazy" className="size-8" />
            : <FlameMark className="size-8" />}
          <p><span className="font-display font-bold text-cream">{eng.businessName}</span> · Gas Safe registered No. {eng.gasSafeNumber}</p>
        </div>
        <div className="flex gap-5">
          <a href={call} className="underline underline-offset-2 hover:text-cream">{displayNumber(eng.businessNumber)}</a>
          <Link href={`/site/${eng.slug}/privacy`} className="underline underline-offset-2 hover:text-cream">Privacy</Link>
        </div>
      </div>
    </footer>
  );
}
