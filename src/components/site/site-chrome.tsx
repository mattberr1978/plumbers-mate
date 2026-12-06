import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import type { Engineer } from '@/db/schema';
import { displayNumber } from '@/server/site';
import type { SiteStatusTone } from '@/server/site-data';
import FlameMark from '@/components/site/flame-mark';
import { CallButton } from '@/components/site/buttons';
import LiveStrip from '@/components/site/status-line';
import MobileBar from '@/components/site/mobile-bar';
import { siteVars } from '@/components/site/notebook';

/** Shared top and bottom of every page of an engineer's website ("engineer's notebook", W3). */

/** Gas emergencies are the only thing on the site in red. Never remove this line. */
export function GasEmergencyNote() {
  return (
    <div role="note" className="flex items-center justify-center gap-2 bg-gas-red px-4 py-1.5 text-center text-[15px] leading-[20px] font-bold text-white">
      <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
      <span>Smell gas? Call the National Gas Emergency number <a className="underline underline-offset-2" href="tel:08001119999">0800 111 999</a> now.</span>
    </div>
  );
}

/** `home` is '' on the home page (links stay on the page) or the home page's path on area pages. */
export function SiteHeader({ eng, call, first, home = '' }: { eng: Engineer; call: string; first: string; home?: string }) {
  return (
    <header className="nb-dark sticky top-0 z-20 bg-van text-white">
      <div className="mx-auto flex min-h-[68px] max-w-6xl items-center gap-3 px-5 py-2.5">
        <a href={home || '#top'} className="flex min-w-0 items-center gap-3">
          {eng.branding.markUrl
            // eslint-disable-next-line @next/next/no-img-element -- a small SVG; next/image adds nothing here
            ? <img src={eng.branding.markUrl} alt="" width={40} height={40} className="size-10 shrink-0" fetchPriority="high" />
            : <FlameMark className="size-10 shrink-0" />}
          <span className="min-w-0">
            <span className="block font-nb-head text-[26px] leading-none font-extrabold tracking-[0.02em] uppercase">{eng.businessName}</span>
            <span className="mt-1 block font-nb-head text-[13px] leading-none font-semibold tracking-[0.12em] text-pipe uppercase">Gas Safe reg. {eng.gasSafeNumber}</span>
          </span>
        </a>
        <nav aria-label="Main" className="ml-auto hidden items-center gap-6 font-nb-head text-[17px] font-semibold tracking-[0.08em] uppercase md:flex">
          <a href={`${home}#services`} className="hover:text-pipe">Services</a>
          <a href={`${home}#areas`} className="hover:text-pipe">Areas</a>
          <a href="#enquiry" className="hover:text-pipe">Message {first}</a>
        </nav>
        <CallButton number={eng.businessNumber} href={call} label={`Call ${first}`} size="sm" className="ml-auto shrink-0 rounded-[10px] md:ml-0" />
      </div>
    </header>
  );
}

/** Like the side of a van: the name huge, the trade line and number underneath. */
export function SiteFooter({ eng, call }: { eng: Engineer; call: string }) {
  const words = eng.businessName.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : '';
  const base = eng.branding.areas[0];
  return (
    <footer className="nb-dark bg-van py-10 text-white">
      <div className="mx-auto max-w-6xl px-5">
        <p className="font-nb-head text-[clamp(44px,9vw,96px)] leading-[0.9] font-extrabold uppercase" aria-hidden="true">
          {words.join(' ')}{last ? <> <span className="text-pipe">{last}</span></> : null}
        </p>
        <p className="mt-3 font-nb-head text-[18px] leading-[24px] font-semibold tracking-[0.1em] text-on-van uppercase">
          <span className="sr-only">{eng.businessName} · </span>Gas &amp; heating{base ? ` · ${base}` : ''} · <a href={call} className="underline underline-offset-4 hover:text-white">{displayNumber(eng.businessNumber)}</a>
        </p>
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[15px] text-on-van">
          <span>Gas Safe registered No. {eng.gasSafeNumber}</span>
          <Link href={`/site/${eng.slug}/privacy`} className="underline underline-offset-2 hover:text-white">Privacy</Link>
        </p>
      </div>
    </footer>
  );
}

/** The whole page frame: emergency line, live strip, header, the page, the van footer and the phone's Call / Message bar. */
export function SiteShell({ eng, call, first, status, home, children }: { eng: Engineer; call: string; first: string; status: { text: string; tone: SiteStatusTone }; home?: string; children: React.ReactNode }) {
  return (
    <div data-site className="nb-paper pb-20 font-nb-body text-[17px] leading-[27px] text-nb-ink md:pb-0" style={siteVars(eng.branding) as React.CSSProperties}>
      <GasEmergencyNote />
      <LiveStrip {...status} />
      <SiteHeader eng={eng} call={call} first={first} home={home} />
      {children}
      <SiteFooter eng={eng} call={call} />
      {/* Mobile: call and message always within thumb reach */}
      <MobileBar first={first} callHref={call} number={eng.businessNumber} />
    </div>
  );
}
