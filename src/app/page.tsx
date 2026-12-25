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
import ActionBar from '@/components/landing/action-bar';
import { CallerScreen, NextStopScreen, PasteToRouteScreen, Phone, TallyScreen } from '@/components/landing/phone';
import ScrollTo from '@/components/landing/scroll-to';
import { tryPlumbersMateAction } from './try/actions';

// Decided when the page is asked for, so the live copy never shows the demo links.
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Plumbers Mate – get through your contract list without losing your own customers',
  description: 'For self-employed gas engineers on a contractor’s list. Paste the list and get your route, have your own callers texted back, and finish with a tally to copy into the portal. Early access.',
};

/**
 * The front page: sells Plumbers Mate to gas engineers (design: docs/design/plumbers-mate-site.md).
 * It follows his day: the contractor's list, his own callers while he's on it, the tally at the end.
 * No price and no invented numbers or reviews, and never a contractor's name. Gary's quote is a marked slot that only shows in the demo until
 * there's a real one (GARY_QUOTE). The early access form is the L2 "Try Plumbers Mate" form, open to everyone.
 */

/** A real quote from Gary, in his words, once he's given one. Until then the slot only shows in the demo. */
const GARY_QUOTE: string | null = null;

const wrap = 'mx-auto w-full max-w-[70rem] px-5';
const btn = 'inline-flex min-h-14 items-center justify-center rounded-[12px] px-6 font-cond text-[22px] font-bold focus-visible:outline-3 focus-visible:outline-offset-3';
const primary = `${btn} bg-pipe text-van hover:bg-[#cf9620] focus-visible:outline-white`;
const field = 'mt-1 block min-h-12 w-full rounded-[10px] border-2 border-steel bg-paper px-3 text-[17px] text-nb-ink focus:border-van focus:outline-none';
const h2 = 'font-cond text-[32px] leading-[36px] font-bold text-van md:text-[48px] md:leading-[52px]';
const eyebrow = 'font-cond text-[17px] font-bold tracking-[0.08em] text-pipe-ink uppercase';

const h2Small = 'font-cond text-[28px] leading-[32px] font-bold md:text-[34px] md:leading-[38px]';

function Fact({ children }: { children: ReactNode }) {
  return <li className="flex gap-3 text-[18px] leading-7"><span aria-hidden className="mt-2.5 size-2.5 shrink-0 bg-pipe" /><span>{children}</span></li>;
}

/** One part of the day: words on one side, the phone on the other. */
function Part({ id, when, title, children, phone, flip = false }: { id: string; when: string; title: string; children: ReactNode; phone: ReactNode; flip?: boolean }) {
  return (
    <section aria-labelledby={id} className={flip ? 'bg-paper' : ''}>
      <div className={`${wrap} grid items-center gap-7 pt-11 md:grid-cols-2 md:gap-16 md:py-24`}>
        <div className={flip ? 'md:order-2' : ''}>
          <p className={eyebrow}>{when}</p>
          <h2 id={id} className={`${h2} mt-1`}>{title}</h2>
          <ul className="mt-5 max-w-[60ch] space-y-3">{children}</ul>
        </div>
        <div className={flip ? 'md:order-1' : ''}>{phone}</div>
      </div>
    </section>
  );
}

const QUESTIONS: [string, string][] = [
  ['Will my contractor mind?', 'Ask them – it’s their work, so it’s their call. What you can tell them: it’s your own planner for getting round the list. It keeps addresses and job numbers, and it’s built to leave tenants’ names and phone numbers out. It doesn’t connect to their system.'],
  ['Do I still use the contractor’s app and portal?', 'Yes. You close jobs and invoice exactly as they ask. Plumbers Mate gives you the route and a tally to copy from; it doesn’t send them anything.'],
  ['Do I need a new number?', 'No. You keep your own mobile number. Calls you can’t answer are passed to Plumbers Mate, which texts the caller back for you and takes their message.'],
  ['Will my customers see something odd?', 'They get a short, polite text in your name, the same way you’d word it. Your certificates and invoices carry your business name and your Gas Safe number.'],
  ['Does it work on my phone?', 'Yes – iPhone or Android. It runs in your phone’s browser; add it to your home screen and it opens like any other app. Nothing to download from an app store.'],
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
          <div className={`${wrap} grid items-center gap-9 pt-8 pb-12 md:grid-cols-[1.2fr_1fr] md:gap-12 md:pt-14 md:pb-20`}>
            <div>
              <p className="font-cond text-[17px] font-bold tracking-[0.06em] text-pipe uppercase">For gas engineers on a contractor’s list</p>
              <h1 id="hero" className="mt-3 font-cond text-[44px] leading-[46px] font-bold text-balance md:text-[56px] md:leading-[58px] lg:text-[72px] lg:leading-[72px]">Get through your contract list without losing your own customers.</h1>
              <p className="mt-5 max-w-[52ch] text-[19px] leading-[29px] text-on-van">
                Paste the day’s list and get your route. Your own callers get a text back while you’re on it. Finish with a tally to copy into the contractor’s portal.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                {/* On a phone the bar at the bottom of the screen is this button. */}
                <a href="#try" className={`${primary} max-md:hidden`}>Get early access</a>
                {demoHref && <a href={demoHref} className={`${btn} border-2 border-on-van text-white hover:bg-van-2 focus-visible:outline-pipe max-md:w-full`}>Have a look round the demo</a>}
              </div>
            </div>
            <Phone note="Example: made-up names and addresses" label="Example of today’s list part-way through: the next job is 5 Quarry Mews, with a Done button and a No access button. Below it, a missed call from one of your own customers, marked: text sent to your caller."><NextStopScreen /></Phone>
          </div>
        </section>

        <Part id="route" when="Morning" title="Paste your list, get your route" phone={<Phone cut label="Example of a contractor’s message with five of the day’s jobs, marked AM or PM, and the same jobs below it in driving order. One PM job sits between two AM jobs, marked: passing it, knock early."><PasteToRouteScreen /></Phone>}>
          <Fact>Copy the message your jobs come in and paste it. No typing out addresses.</Fact>
          <Fact><b>AMs come first</b>, in driving order, to get you round them by 1pm.</Fact>
          <Fact><b>PMs you’re passing anyway</b> are pointed out, so you can knock early.</Fact>
        </Part>

        <Part id="callers" when="While you’re on the list" title="Your own customers don’t get forgotten" flip phone={<Phone cut label="Example of a missed call at 10:41, the text sent back for you, the caller’s reply asking for a new combi, and an alert on your phone saying: big job, new combi."><CallerScreen /></Phone>}>
          <Fact>Can’t pick up? Your caller gets a text in your name, asking what they need.</Fact>
          <Fact><b>Big jobs reach you.</b> A new boiler sends an alert to your phone, and a gas smell goes to the top.</Fact>
          <Fact>We’re still testing this part. It isn’t switched on for real phones yet.</Fact>
        </Part>

        <Part id="tally" when="Last job done" title="Copy your tally, then ring your own work" phone={<Phone cut label="Example of a finished list: 16 done and 2 no access, each with its job number, and a button to copy the tally. Below it, two of your own customers to ring: Tom about a new combi and Sue about a yearly service."><TallyScreen /></Phone>}>
          <Fact>Every job with its number, marked done or no access.</Fact>
          <Fact><b>Copy it, then fill in the contractor’s portal</b> as you do now. We don’t make a second invoice for contract work.</Fact>
        </Part>

        {/* His private jobs' paperwork, and who it's made with */}
        <section className="bg-van text-white">
          <div className={`${wrap} grid gap-8 py-11 md:grid-cols-2 md:gap-16 md:py-20`}>
            <div>
              <h2 className={h2Small}>Private certificates and invoices, in the same app</h2>
              <p className="mt-3 max-w-[55ch] text-[18px] leading-7 text-on-van">Fill in a gas safety record or service record on site, get it signed on the screen, then send it and the invoice by WhatsApp, text or email.</p>
            </div>
            <div>
              <h2 className={h2Small}>Built with a working gas engineer</h2>
              <p className="mt-3 max-w-[55ch] text-[18px] leading-7 text-on-van">Gary is Gas Safe registered and works for himself in Lee, South-East London. The app is shaped round how his day really goes.</p>
              {GARY_QUOTE ? (
                <blockquote className="mt-6 border-l-4 border-pipe pl-5 font-cond text-[26px] leading-[32px] font-semibold">“{GARY_QUOTE}” <footer className="mt-2 font-app text-[16px] font-normal text-on-van">Gary, gas engineer, Lee</footer></blockquote>
              ) : demo ? (
                <p className="mt-6 rounded-[12px] border-2 border-dashed border-pipe p-4 text-on-van" data-testid="quote-slot">[Quote from Gary, in his own words – to collect. This box only shows in the demo.]</p>
              ) : null}
            </div>
          </div>
        </section>

        {/* Questions */}
        <section aria-labelledby="faq" className={`${wrap} py-11 md:py-24`}>
          <h2 id="faq" className={h2}>Questions engineers ask</h2>
          <div className="mt-6 max-w-[60ch] divide-y divide-steel border-y border-steel">
            {QUESTIONS.map(([qq, a]) => (
              <details key={qq} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 min-h-14 py-2.5 font-cond text-[20px] leading-6 md:text-[22px] font-bold text-van focus-visible:outline-3 focus-visible:outline-van">
                  {qq}<span aria-hidden className="text-[26px] text-pipe-ink transition group-open:rotate-45">+</span>
                </summary>
                <p className="pb-4 text-[18px] leading-7">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Early access */}
        <section id="try" aria-labelledby="try-title" className="border-t border-steel bg-paper">
          <div className={`${wrap} grid gap-6 py-11 md:grid-cols-2 md:gap-16 md:py-24`}>
            <div>
              <h2 id="try-title" className={h2}>Get early access</h2>
              <p className="mt-4 max-w-[50ch] text-[18px] leading-7">We’re letting a few more gas engineers in while we test it. Leave your name and mobile and Matt will give you a ring to say what’s ready and set you up.</p>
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
      </main>

      <footer className="bg-van text-on-van">
        <div className={`${wrap} flex flex-col gap-4 py-8 md:flex-row md:items-center md:justify-between`}>
          <p className="font-cond text-[22px] font-bold whitespace-nowrap text-white">Plumbers Mate</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/login" className="underline underline-offset-2 hover:text-white">Engineer log in</Link>
            {demo && links.filter((l) => l.href !== '/login').map((l) => <Link key={l.href} href={l.href} className="underline underline-offset-2 hover:text-white">{l.label}</Link>)}
          </nav>
        </div>
      </footer>

      <ActionBar hideAt="try"><a href="#try" className={`${primary} w-full`}>Get early access</a></ActionBar>
    </div>
  );
}
