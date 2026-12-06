import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BadgeCheck, CalendarClock, CheckCircle2, ClipboardCheck, Flame, House, MapPin, MessageSquareText, PhoneCall, Star, Wrench } from 'lucide-react';
import { formatHour } from '@/domain/time';
import { usualStart } from '@/domain/availability';
import { systemClock } from '@/domain/time';
import { buildFaqJsonLd, buildLocalBusinessJsonLd, jsonLdHtml } from '@/server/site';
import { areaSlug, engineerForSite, siteFaqs, siteStatusLine, siteUrl } from '@/server/site-data';
import { callHref, isDemo } from '@/server/demo';
import { CallButton, SecondaryButton } from '@/components/site/buttons';
import MobileBar from '@/components/site/mobile-bar';
import { GasEmergencyNote, SiteFooter, SiteHeader } from '@/components/site/site-chrome';
import StatusLine from '@/components/site/status-line';
import Faq from '@/components/site/faq';
import RecentWork from '@/components/site/recent-work';
import EnquirySection from '@/components/site/enquiry-section';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };


export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const eng = await engineerForSite((await params).slug);
  if (!eng) return {};
  const areas = eng.branding.areas.slice(0, 4).join(', ');
  return {
    title: `${eng.businessName} – Gas Safe engineer in ${areas}`,
    description: `Boiler installs, servicing, repairs and landlord gas safety certificates in ${areas}. Gas Safe registered No. ${eng.gasSafeNumber}.`,
    alternates: { canonical: siteUrl(eng) },
    openGraph: {
      type: 'website',
      locale: 'en_GB',
      siteName: eng.businessName,
      title: `${eng.businessName} – Gas Safe engineer in ${areas}`,
      description: `Boiler installs, servicing and repairs in ${areas}. Gas Safe registered No. ${eng.gasSafeNumber}.`,
      url: siteUrl(eng),
    },
  };
}

const OTHER_SERVICES = [
  { icon: Wrench, title: 'Breakdowns and repairs', body: 'No heating or hot water? Leave a message with your postcode and you’ll get a call back.' },
  { icon: CalendarClock, title: 'Boiler servicing', body: 'Yearly services to keep your boiler safe, efficient and within its warranty.' },
  { icon: ClipboardCheck, title: 'Landlord gas safety certificates', body: 'Gas safety checks and records for landlords and letting agents.' },
  { icon: House, title: 'General plumbing', body: 'Leaks, taps, radiators, valves and the jobs that never quite get done.' },
];

const eyebrow = 'text-[13px] font-bold uppercase tracking-[0.08em]';
const h2 = 'font-display text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] text-ink md:text-[40px] md:leading-[46px]';

export default async function EngineerSite({ params }: Props) {
  const { slug } = await params;
  const eng = await engineerForSite(slug);
  if (!eng) notFound();
  const first = eng.branding.ownerFirstName || eng.businessName;
  const after = formatHour(usualStart(eng.settings) ?? eng.settings.callbackFrom);
  const call = callHref(eng);
  const areas = eng.branding.areas;
  const demo = isDemo();
  const jsonLd = buildLocalBusinessJsonLd(eng, siteUrl(eng));
  const realReviews = eng.branding.reviews.filter((r) => !r.text.startsWith('['));
  const status = siteStatusLine(systemClock.now(), eng.settings, first);
  const faqs = siteFaqs({ first, areas, gasSafeNumber: eng.gasSafeNumber });

  return (
    <div data-site className="bg-cream pb-20 font-sans text-[17px] leading-[27px] text-body md:pb-0">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(buildFaqJsonLd(faqs)) }} />

      <GasEmergencyNote />
      <SiteHeader eng={eng} call={call} first={first} />

      <main id="top">
        {/* Hero: personal headline on ink, with facts in a trust card */}
        <section className="bg-ink text-cream">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.25fr_1fr] md:items-center md:py-24">
            <div>
              <p className={`${eyebrow} flex items-center gap-2 text-accent`}>
                <BadgeCheck className="size-4" aria-hidden="true" /> Gas Safe registered · No. {eng.gasSafeNumber}
              </p>
              <h1 className="mt-4 font-display text-[44px] leading-[48px] font-extrabold tracking-[-0.025em] md:text-[64px] md:leading-[68px]">
                Your local gas engineer in {areas[0] ?? 'your area'}{areas[1] ? <> &amp; {areas[1]}</> : null}.
              </h1>
              <p className="mt-5 max-w-prose text-[19px] leading-[30px] text-on-ink-muted">
                Boilers fitted, serviced and fixed by {first} – one local, Gas Safe registered engineer. The person you speak to is the person who turns up.
              </p>
              <StatusLine {...status} />
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <CallButton number={eng.businessNumber} href={call} />
                <SecondaryButton href="#enquiry" onInk quote>Get a boiler quote</SecondaryButton>
              </div>
            </div>

            <aside aria-label="At a glance" className="rounded-xl bg-paper p-6 text-body shadow-card md:p-8">
              <p className={`${eyebrow} text-muted`}>At a glance</p>
              <ul className="mt-4 divide-y divide-line">
                <li className="flex gap-4 py-4 first:pt-0">
                  <BadgeCheck className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden="true" />
                  <div><p className="font-bold text-ink">Gas Safe registered</p><p className="text-[15px] leading-[22px] text-muted">Registration No. {eng.gasSafeNumber} – <a href="https://www.gassaferegister.co.uk/" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-2">Check it on the Gas Safe Register<span className="sr-only"> (opens in a new tab)</span></a>.</p></div>
                </li>
                <li className="flex gap-4 py-4">
                  <MapPin className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden="true" />
                  <div><p className="font-bold text-ink">Local to {areas[0]}</p><p className="text-[15px] leading-[22px] text-muted">{areas.slice(1, 5).join(', ')}{areas.length > 5 ? ' and nearby' : ''}.</p></div>
                </li>
                <li className="flex gap-4 py-4 last:pb-0">
                  <PhoneCall className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden="true" />
                  <div><p className="font-bold text-ink">Never left hanging</p><p className="text-[15px] leading-[22px] text-muted">On a job? Leave a message – you’ll get a text straight away and a call back after {after}.</p></div>
                </li>
              </ul>
            </aside>
          </div>
        </section>

        {/* Services: one featured, the rest as a list (not identical cards) */}
        <section id="services" aria-labelledby="services-h" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
            <p className={`${eyebrow} text-primary`}>What {first} does</p>
            <h2 id="services-h" className={`mt-2 ${h2}`}>Gas and heating, done properly</h2>
            <div className="mt-10 grid gap-8 lg:grid-cols-[1.1fr_1fr]">
              <article className="rounded-lg border border-[#f6d2b8] bg-primary-soft p-7 md:p-9">
                <Flame className="size-9 text-primary" aria-hidden="true" />
                <h3 className="mt-4 font-display text-[28px] leading-[34px] font-extrabold tracking-[-0.02em] text-ink">New boilers and replacements</h3>
                <p className="mt-3 max-w-prose">Thinking about a new boiler? Send a few details and photos and {first} can talk you through the options before visiting.</p>
                <ul className="mt-5 space-y-2.5">
                  {['Combi, system and regular boilers', 'Old back boilers swapped for modern ones', 'Quote from a quick visit or a few photos'].map((t) => (
                    <li key={t} className="flex gap-3"><CheckCircle2 className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" /><span className="text-ink">{t}</span></li>
                  ))}
                </ul>
                <a href="#enquiry" data-quote className="mt-7 inline-flex min-h-12 items-center rounded-md bg-ink px-5 font-bold text-cream hover:bg-ink/90 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-accent focus-visible:ring-offset-2">Get a boiler quote</a>
              </article>
              <ul className="divide-y divide-line rounded-lg border border-line bg-paper">
                {OTHER_SERVICES.map(({ icon: Icon, title, body }) => (
                  <li key={title} className="flex gap-4 p-6">
                    <span className="grid size-11 shrink-0 place-items-center rounded-sm bg-cream"><Icon className="size-6 text-ink" aria-hidden="true" /></span>
                    <div><h3 className="font-display text-[22px] leading-[28px] font-bold tracking-[-0.01em] text-ink">{title}</h3><p className="mt-1 text-[15px] leading-[23px] text-muted">{body}</p></div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* How it works – the real call-back flow */}
        <section aria-labelledby="how-h" className="border-y border-line bg-paper">
          <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
            <h2 id="how-h" className={h2}>How it works</h2>
            <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
              {[
                { icon: MessageSquareText, t: 'Call, text or send the form', b: 'Tell us what’s wrong and your postcode. If {first} is up a ladder, the phone takes a message.' },
                { icon: PhoneCall, t: `${first} calls you back`, b: `You get a text straight away, then a call back after ${after} to talk it through and book a time.` },
                { icon: Wrench, t: 'Sorted', b: 'A Gas Safe registered engineer turns up, explains what’s wrong and gets it done.' },
              ].map(({ icon: Icon, t, b }, i) => (
                <li key={t} className="flex gap-4 md:block">
                  <div className="flex shrink-0 items-center gap-3 self-start">
                    <span className="grid size-11 place-items-center rounded-full bg-ink font-display text-lg font-extrabold text-cream" aria-hidden="true">{i + 1}</span>
                    <Icon className="hidden size-6 text-primary md:block" aria-hidden="true" />
                  </div>
                  <div className="md:mt-4">
                    <h3 className="font-display text-[22px] leading-[28px] font-bold text-ink"><span className="sr-only">Step {i + 1}: </span>{t}</h3>
                    <p className="mt-2 max-w-prose text-muted">{b.replace('{first}', first)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Meet the engineer + areas */}
        <section id="areas" aria-labelledby="areas-h" className="scroll-mt-20">
          <div className="mx-auto grid max-w-6xl items-start gap-10 px-5 py-16 md:grid-cols-2 md:py-24">
            <div>
              <p className={`${eyebrow} text-primary`}>Meet {first}</p>
              <h2 className={`mt-2 ${h2}`}>A local engineer, not a call centre</h2>
              {eng.branding.about && <p className="mt-4 max-w-prose">{eng.branding.about}</p>}
              {demo && <p className="mt-8 text-[15px] text-muted">Your photo and Google reviews appear here.</p>}
            </div>
            <div className="self-start rounded-lg border border-line bg-paper p-7">
              <h2 id="areas-h" className="font-display text-[28px] leading-[34px] font-extrabold tracking-[-0.02em] text-ink">Areas covered</h2>
              <p className="mt-2 text-muted">Based in {areas[0]}, covering:</p>
              <ul aria-label="Areas covered" className="mt-5 flex flex-wrap gap-2">
                {areas.map((a, i) => (
                  <li key={a} className={`inline-flex items-center gap-1.5 text-[15px] font-semibold text-ink ${i === 0 ? 'border-b-2 border-primary pb-0.5' : ''}`}>
                    <MapPin className="size-4 text-primary" aria-hidden="true" />
                    <Link href={`/site/${eng.slug}/${areaSlug(a)}`} className="inline-flex min-h-8 items-center underline decoration-line underline-offset-4 hover:text-primary hover:decoration-primary">{a}</Link>
                    {i === 0 && <span className="font-normal text-muted"> · Based here</span>}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-[15px] text-muted">Not listed? Get in touch – {first} will tell you straight if it’s doable.</p>
            </div>
          </div>
        </section>

        {realReviews.length > 0 && (
          <section aria-labelledby="reviews-h" className="bg-ink text-cream">
            <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
              <h2 id="reviews-h" className="font-display text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] md:text-[40px] md:leading-[46px]">What customers say</h2>
              <ul className="mt-8 grid gap-5 md:grid-cols-2">
                {realReviews.map((r, i) => (
                  <li key={i} className="rounded-lg bg-white/5 p-6 ring-1 ring-white/10">
                    <div className="flex gap-0.5 text-accent" aria-hidden="true">{Array.from({ length: 5 }, (_, k) => <Star key={k} className="size-4 fill-current" />)}</div>
                    <blockquote className="mt-3 text-[19px] leading-[30px]">“{r.text}”</blockquote>
                    <p className="mt-3 text-[15px] font-semibold text-on-ink-muted">— {r.author}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <RecentWork photos={eng.branding.workPhotos ?? []} demo={demo} />

        <Faq faqs={faqs} />

        <EnquirySection eng={eng} first={first} after={after} call={call} />
      </main>

      <SiteFooter eng={eng} call={call} />

      {/* Mobile: call and enquire always within thumb reach */}
      <MobileBar first={first} callHref={call} number={eng.businessNumber} />
    </div>
  );
}
