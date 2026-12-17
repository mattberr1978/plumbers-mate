import Link from 'next/link';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { getDb } from '@/db/client';
import { config } from '@/config';
import { homeLinks } from '@/server/home';
import { isDemo } from '@/server/demo';
import { pickReferrer, TRADES, CONSENT_COPY, asSource } from '@/domain/referrals';
import { referrerFor } from '@/server/referrals';
import RefCookie from '@/components/ref-cookie';
import { InboxScreen, MissedCallScreen, Phone, RecordScreen, RoundScreen } from '@/components/landing/phone';
import ScrollTo from '@/components/landing/scroll-to';
import { tryPlumbersMateAction } from './try/actions';

// Decided when the page is asked for, so the live copy never shows the demo links.
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Plumbers Mate – never lose a big job to a missed call',
  description: 'Texts back every caller you can’t answer, shows you who to ring first, and does your gas certificates and invoices in the same app. Built with a working gas engineer.',
};

/**
 * The front page: sells Plumbers Mate to gas engineers (design: docs/design/plumbers-mate-site.md).
 * No price and no invented numbers or reviews. Gary's quote is a marked slot that only shows in the demo until
 * there's a real one (GARY_QUOTE). The early access form is the L2 "Try Plumbers Mate" form, open to everyone.
 */

/** A real quote from Gary, in his words, once he's given one. Until then the slot only shows in the demo. */
const GARY_QUOTE: string | null = null;

const wrap = 'mx-auto w-full max-w-[70rem] px-5';
const btn = 'inline-flex min-h-14 items-center justify-center rounded-[12px] px-6 font-cond text-[22px] font-bold focus-visible:outline-3 focus-visible:outline-offset-3';
const primary = `${btn} bg-pipe text-van hover:bg-[#cf9620] focus-visible:outline-white`;
const field = 'mt-1 block min-h-12 w-full rounded-[10px] border-2 border-steel bg-paper px-3 text-[17px] text-nb-ink focus:border-van focus:outline-none';
const h2 = 'font-cond text-[34px] leading-[38px] font-bold text-van md:text-[48px] md:leading-[52px]';
const eyebrow = 'font-cond text-[15px] font-bold tracking-[0.08em] text-pipe-ink uppercase';

function Fact({ children }: { children: ReactNode }) {
  return <li className="flex gap-3 text-[18px] leading-7"><span aria-hidden className="mt-2.5 size-2.5 shrink-0 bg-pipe" /><span>{children}</span></li>;
}

function Feature({ id, kicker, title, children, phone, flip = false }: { id: string; kicker: string; title: string; children: ReactNode; phone: ReactNode; flip?: boolean }) {
  return (
    <section aria-labelledby={id} className={`${wrap} grid items-center gap-10 py-[72px] md:grid-cols-2 md:gap-16 md:py-[112px]`}>
      <div className={flip ? 'md:order-2' : ''}>
        <p className={eyebrow}>{kicker}</p>
        <h2 id={id} className={`${h2} mt-2`}>{title}</h2>
        <ul className="mt-6 max-w-[60ch] space-y-3 text-nb-ink">{children}</ul>
      </div>
      <div className={flip ? 'md:order-1' : ''}>{phone}</div>
    </section>
  );
}

const QUESTIONS: [string, string][] = [
  ['Do I need a new number?', 'No. You keep your own mobile number. Calls you can’t answer are passed to Plumbers Mate, which texts the caller back for you and takes their message.'],
  ['Does it work on my phone?', 'Yes – iPhone or Android. It runs in your phone’s browser; add it to your home screen and it opens like any other app. Nothing to download from an app store.'],
  ['Will my customers see something odd?', 'They get a short, polite text in your name, the same way you’d word it. Your certificates and invoices carry your business name and your Gas Safe number.'],
  ['What happens to my customers’ details?', 'They’re used to run your jobs and nothing else. We never sell them, and customers can reply STOP to any text.'],
  ['What does it cost?', 'We’re testing it with a few engineers first. We’ll talk price with you before you pay anything.'],
];

export default async function Home({ searchParams }: { searchParams: Promise<{ ref?: string; src?: string; thanks?: string; error?: string }> }) {
  const q = await searchParams;
  const demo = isDemo();
  const { links } = homeLinks();
  // A job link from an engineer with Referral rewards on tags the lead to them (L2).
  const ref = pickReferrer((await cookies()).get('pm_ref')?.value ?? null, q.ref ?? null);
  const referrer = await referrerFor(await getDb(), ref);
  const demoHref = demo ? '/login' : config().DEMO_URL ?? null;

  return (
    <div className="min-h-dvh bg-enamel font-app text-nb-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-pipe focus:px-3 focus:py-2 focus:text-van">Skip to content</a>

      <header className="bg-van text-white">
        <div className={`${wrap} flex h-16 items-center justify-between`}>
          <Link href="/" className="flex items-center gap-2.5 font-cond text-[24px] font-bold focus-visible:outline-3 focus-visible:outline-pipe">
            <span aria-hidden className="grid size-8 place-items-center rounded-[8px] bg-pipe font-cond text-[20px] text-van">P</span>Plumbers Mate
          </Link>
          <Link href="/login" className="rounded-[10px] border-2 border-on-van px-4 py-1.5 font-cond text-[18px] font-bold text-white hover:bg-van-2 focus-visible:outline-3 focus-visible:outline-pipe">Log in</Link>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <section aria-labelledby="hero" className="bg-van text-white">
          <div className={`${wrap} grid items-center gap-10 pt-10 pb-16 md:grid-cols-[1.15fr_1fr] md:pt-16 md:pb-24`}>
            <div>
              <p className="font-cond text-[15px] font-bold tracking-[0.08em] text-pipe uppercase">For gas engineers who work on their own</p>
              <h1 id="hero" className="mt-3 font-cond text-[48px] leading-[50px] font-bold md:text-[76px] md:leading-[76px]">Never lose a big job to a missed call.</h1>
              <p className="mt-5 max-w-[60ch] text-[19px] leading-[30px] text-on-van">
                Plumbers Mate texts back every caller you can’t answer, shows you which ones to ring first, and does your gas certificates and invoices in the same app. Built with a working gas engineer in South-East London.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="#try" className={primary}>Get early access</a>
                {demoHref && <a href={demoHref} className={`${btn} border-2 border-on-van text-white hover:bg-van-2 focus-visible:outline-pipe`}>Have a look round the demo</a>}
              </div>
            </div>
            <Phone label="A missed call, the text sent back for you, the customer's reply and a big-job alert"><MissedCallScreen /></Phone>
          </div>
        </section>

        {/* The problem */}
        <section aria-labelledby="problem" className="border-b border-steel bg-paper">
          <div className={`${wrap} py-[72px] md:py-[96px]`}>
            <h2 id="problem" className={h2}>You can’t answer the phone with your head in a boiler.</h2>
            <ul className="mt-8 grid gap-4 md:grid-cols-3 md:gap-8">
              <Fact>The phone goes while you’re mid-job, up a loft or driving.</Fact>
              <Fact>A caller who gets no answer often just rings the next engineer on the list.</Fact>
              <Fact>And the certificates and invoices wait until you’re home and knackered.</Fact>
            </ul>
          </div>
        </section>

        <Feature id="calls" kicker="Calls" title="Every caller gets a text back in seconds" phone={<Phone label="The inbox: a gas smell first, then a fault code, then a big job"><InboxScreen /></Phone>}>
          <Fact>Miss a call and the caller gets a friendly text in your name straight away, asking what they need and where they are.</Fact>
          <Fact>Their reply lands in one inbox, sorted for you: <b>gas smells first</b>, then no heat and vulnerable people, then big jobs.</Fact>
          <Fact>A new boiler or a quote gets a <b>£ Big job</b> flag and an alert, so the good work doesn’t sit at the bottom.</Fact>
          <Fact>Mention an error code and it’s read for you – “EA: no flame” – before you ring back.</Fact>
        </Feature>

        <div className="bg-paper">
          <Feature id="rounds" kicker="Services" title="Your services, grouped without you trying" flip phone={<Phone label="A Tuesday in Lee and Eltham with four stops and the drive between them"><RoundScreen /></Phone>}>
            <Fact>Next year’s service goes on a day you’re already round the corner, so your days fill up street by street on their own.</Fact>
            <Fact>When a service is coming due, the customer is offered your day and a time by text. They reply <b>YES</b> and it’s booked.</Fact>
            <Fact>A landlord with five flats gets one text, and they all go on the same day, back to back.</Fact>
            <Fact>Each day shows on a map in driving order, with the drive between each stop.</Fact>
          </Feature>
        </div>

        <Feature id="paperwork" kicker="Paperwork" title="Certificates and invoices before you leave the drive" phone={<Phone label="A finished gas safety record, ready to send by WhatsApp, text or email"><RecordScreen /></Phone>}>
          <Fact>Landlord and homeowner gas safety records, service records, warning notices and invoices – laid out the way you’re used to.</Fact>
          <Fact>Sign on the screen and send it by WhatsApp, text or email from your own phone.</Fact>
          <Fact>Next year’s visit is pencilled in as you send it, and the reminder goes out on its own.</Fact>
        </Feature>

        {/* Works with what you've got */}
        <section aria-labelledby="fits" className="bg-van text-white">
          <div className={`${wrap} py-[72px] md:py-[96px]`}>
            <h2 id="fits" className="font-cond text-[34px] leading-[38px] font-bold md:text-[48px] md:leading-[52px]">Works with what you’ve already got</h2>
            <ul className="mt-8 grid gap-5 text-on-van md:grid-cols-3 md:gap-8">
              <Fact><b className="text-white">Your own number.</b> Only the calls you can’t answer are passed on.</Fact>
              <Fact><b className="text-white">Your phone’s apps.</b> WhatsApp, texts, email, maps and your calendar – one tap from any job.</Fact>
              <Fact><b className="text-white">No app store.</b> Add it to your home screen and it opens like an app.</Fact>
            </ul>
          </div>
        </section>

        {/* Built with Gary */}
        <section aria-labelledby="built" className={`${wrap} py-[72px] md:py-[112px]`}>
          <div className="max-w-[60ch]">
            <p className={eyebrow}>How it’s made</p>
            <h2 id="built" className={`${h2} mt-2`}>Built on the van, not in an office</h2>
            <p className="mt-5 text-[18px] leading-7">
              Plumbers Mate is being built with Gary, a Gas Safe registered engineer who works for himself in Lee, South-East London. Every screen is tried out on his real working day – between jobs, on his phone – and changed until it’s quicker than the way he did it before.
            </p>
            {GARY_QUOTE ? (
              <blockquote className="mt-8 border-l-4 border-pipe pl-5 font-cond text-[26px] leading-[32px] font-semibold text-van">“{GARY_QUOTE}” <footer className="mt-2 font-app text-[16px] font-normal text-dim">Gary, gas engineer, Lee</footer></blockquote>
            ) : demo ? (
              <p className="mt-8 rounded-[12px] border-2 border-dashed border-pipe bg-paper p-4 text-dim" data-testid="quote-slot">[Quote from Gary, in his own words – to collect. This box only shows in the demo.]</p>
            ) : null}
          </div>
        </section>

        {/* Early access */}
        <section id="try" aria-labelledby="try-title" className="scroll-mt-4 border-y border-steel bg-paper">
          <div className={`${wrap} grid gap-10 py-[72px] md:grid-cols-2 md:py-[96px]`}>
            <div>
              <h2 id="try-title" className={h2}>Get early access</h2>
              <p className="mt-4 max-w-[50ch] text-[18px] leading-7">We’re letting a few more gas engineers in while we test it. Leave your name and mobile and Matt will give you a ring to set you up.</p>
            </div>
            <div data-testid="try-form" className="rounded-[16px] border-2 border-steel bg-enamel p-5">
              {referrer && <RefCookie slug={referrer.slug} />}
              {(q.thanks || q.error) && <ScrollTo id="try" />}
              {q.thanks ? (
                <p role="status" className="rounded-[10px] bg-[#e6f3ec] p-4 font-bold text-go">Thanks – Matt will be in touch.</p>
              ) : (
                <form action={tryPlumbersMateAction} className="space-y-4">
                  {q.error && <p role="alert" className="rounded-[10px] bg-alarm-soft p-3 font-bold text-alarm">{q.error}</p>}
                  {referrer && <><input type="hidden" name="ref" value={referrer.slug} /><input type="hidden" name="src" value={asSource(q.src)} /></>}
                  <label className="block font-bold">Your name<input name="name" required autoComplete="name" className={field} /></label>
                  <label className="block font-bold">Your mobile<input name="phone" type="tel" required autoComplete="tel" className={field} /></label>
                  <label className="block font-bold">Your trade
                    <select name="trade" className={field}>{TRADES.map((t) => <option key={t}>{t}</option>)}</select>
                  </label>
                  <label className="block font-bold">Area postcode <span className="font-normal text-dim">(if you like)</span><input name="postcode" autoComplete="postal-code" className={field} /></label>
                  {referrer && <p>How did you hear? <strong>{referrer.businessName}’s job link</strong></p>}
                  <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
                  <p className="text-[15px] text-dim">{CONSENT_COPY}</p>
                  <button className={`${primary} w-full focus-visible:outline-van`}>Try Plumbers Mate</button>
                </form>
              )}
            </div>
          </div>
        </section>

        {/* Questions */}
        <section aria-labelledby="faq" className={`${wrap} py-[72px] md:py-[112px]`}>
          <h2 id="faq" className={h2}>Questions engineers ask</h2>
          <div className="mt-8 max-w-[60ch] divide-y divide-steel border-y border-steel">
            {QUESTIONS.map(([qq, a]) => (
              <details key={qq} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-cond text-[22px] font-bold text-van focus-visible:outline-3 focus-visible:outline-van">
                  {qq}<span aria-hidden className="text-[26px] text-pipe-ink transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-[18px] leading-7">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="bg-van pb-24 text-on-van md:pb-0">
        <div className={`${wrap} flex flex-col gap-4 py-10 md:flex-row md:items-center md:justify-between`}>
          <p className="font-cond text-[22px] font-bold text-white">Plumbers Mate</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/login" className="underline underline-offset-2 hover:text-white">Engineer log in</Link>
            {demo && links.filter((l) => l.href !== '/login').map((l) => <Link key={l.href} href={l.href} className="underline underline-offset-2 hover:text-white">{l.label}</Link>)}
          </nav>
        </div>
      </footer>

      {/* Phone: the one action within thumb reach. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-van-2 bg-van p-3 md:hidden">
        <a href="#try" className={`${primary} w-full`}>Get early access</a>
      </div>
    </div>
  );
}
