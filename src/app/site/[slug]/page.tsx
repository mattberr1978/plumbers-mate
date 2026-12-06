import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Star } from 'lucide-react';
import { formatHour } from '@/domain/time';
import { usualStart } from '@/domain/availability';
import { systemClock } from '@/domain/time';
import { buildFaqJsonLd, buildLocalBusinessJsonLd, jsonLdHtml } from '@/server/site';
import { areaSlug, engineerForSite, siteFaqs, siteStatusLine, siteUrl } from '@/server/site-data';
import { callHref, isDemo } from '@/server/demo';
import { CallButton, SecondaryButton } from '@/components/site/buttons';
import { SiteShell } from '@/components/site/site-chrome';
import { nbCard, nbH2, nbKicker } from '@/components/site/notebook';
import SafetyTag from '@/components/site/safety-tag';
import PipeRun from '@/components/site/pipe-run';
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

export default async function EngineerSite({ params }: Props) {
  const { slug } = await params;
  const eng = await engineerForSite(slug);
  if (!eng) notFound();
  const first = eng.branding.ownerFirstName || eng.businessName;
  const after = formatHour(usualStart(eng.settings) ?? eng.settings.callbackFrom);
  const call = callHref(eng);
  const areas = eng.branding.areas;
  const base = areas[0];
  const demo = isDemo();
  const jsonLd = buildLocalBusinessJsonLd(eng, siteUrl(eng));
  const realReviews = eng.branding.reviews.filter((r) => !r.text.startsWith('['));
  const status = siteStatusLine(systemClock.now(), eng.settings, first);
  const faqs = siteFaqs({ first, areas, gasSafeNumber: eng.gasSafeNumber });

  return (
    <SiteShell eng={eng} call={call} first={first} status={status}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(buildFaqJsonLd(faqs)) }} />

      <main id="top">
        {/* Hero on van navy: huge condensed headline, the example safety tag, and a gas pipe along the bottom. */}
        <section className="nb-dark relative overflow-hidden bg-van pt-10 pb-[72px] text-white after:absolute after:inset-x-0 after:bottom-[22px] after:h-3.5 after:bg-pipe">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 md:grid-cols-[1.3fr_0.9fr]">
            <div>
              <h1 className="font-nb-head text-[clamp(64px,13vw,132px)] leading-[0.86] font-extrabold tracking-[-0.01em] uppercase">
                Boilers <br />sorted {base ? <span className="text-pipe">in&nbsp;{base}.</span> : <span className="text-pipe">locally.</span>}
              </h1>
              <p className="mt-[18px] max-w-[34ch] text-[19px] leading-[1.5] text-on-van">
                One local gas engineer. The person you speak to is the person who turns up – and leaves your boiler safe.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <SecondaryButton href="#enquiry" quote>Get a boiler quote</SecondaryButton>
                <CallButton number={eng.businessNumber} href={call} tone="outline" />
              </div>
            </div>
            <SafetyTag first={first} area={base} gasSafeNumber={eng.gasSafeNumber} />
          </div>
        </section>

        {/* What he does as a pipe run, beside the job sheet. */}
        <section className="py-14">
          <div className="mx-auto grid max-w-6xl items-start gap-12 px-5 lg:grid-cols-2 lg:gap-10">
            <div id="services" className="scroll-mt-24">
              <p className={nbKicker}>The pipe run</p>
              <h2 className={nbH2}>What {first} does</h2>
              <PipeRun first={first} />
            </div>
            <EnquirySection eng={eng} first={first} after={after} call={call} />
          </div>
        </section>

        {/* How it works – the real call-back flow, as three numbered stops. */}
        <section aria-labelledby="how-h" className="nb-dark bg-van text-white">
          <div className="mx-auto max-w-6xl px-5 py-14">
            <h2 id="how-h" className="font-nb-head text-[clamp(40px,7vw,64px)] leading-[0.95] font-extrabold uppercase">How it works</h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {[
                { t: 'Call, text or send the job sheet', b: `Tell us what’s wrong and your postcode. If ${first} is up a ladder, the phone takes a message.` },
                { t: `${first} calls you back`, b: `You get a text straight away, then a call back after ${after} to talk it through and book a time.` },
                { t: 'Sorted', b: 'A Gas Safe registered engineer turns up, explains what’s wrong and gets it done.' },
              ].map(({ t, b }, i) => (
                <li key={t} className="flex gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-pipe font-nb-head text-[26px] font-extrabold text-van" aria-hidden="true">{i + 1}</span>
                  <div>
                    <h3 className="font-nb-head text-[26px] leading-[1.05] font-extrabold uppercase"><span className="sr-only">Step {i + 1}: </span>{t}</h3>
                    <p className="mt-2 max-w-prose text-on-van">{b}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Meet the engineer, beside his patch as a route line. */}
        <section id="areas" className="scroll-mt-24 py-14">
          <div className="mx-auto grid max-w-6xl items-start gap-12 px-5 md:grid-cols-2 md:gap-10">
            <div>
              <p className={nbKicker}>Meet {first}</p>
              <h2 className={nbH2}>A local engineer, not a call centre</h2>
              <div className={`${nbCard} p-5`}>
                {eng.branding.about && <p className="max-w-prose">{eng.branding.about}</p>}
                <p className={`max-w-prose text-nb-dim ${eng.branding.about ? 'mt-4' : ''}`}>
                  Gas Safe registered No. {eng.gasSafeNumber} – <a href="https://www.gassaferegister.co.uk/" target="_blank" rel="noopener noreferrer" className="font-bold text-nb-ink underline underline-offset-2">Check it on the Gas Safe Register<span className="sr-only"> (opens in a new tab)</span></a>.
                </p>
                {demo && <p className="mt-4 text-[15px] text-nb-dim">Your photo and Google reviews appear here.</p>}
              </div>
            </div>
            <div>
              <p className={nbKicker}>{first}’s patch</p>
              <h2 id="areas-h" className={nbH2}>Areas covered</h2>
              <ul aria-label="Areas covered" className="nb-route flex flex-wrap items-center gap-y-2 font-nb-head text-[20px] font-extrabold uppercase">
                {areas.map((a, i) => (
                  <li key={a} className="inline-flex items-center">
                    <Link
                      href={`/site/${eng.slug}/${areaSlug(a)}`}
                      className={`inline-flex min-h-11 items-center ${i === 0 ? 'rounded-lg bg-van px-2.5 text-white' : 'underline decoration-pipe decoration-2 underline-offset-4 hover:text-pipe-ink'}`}
                    >
                      {a}
                    </Link>
                    {i === 0 && <span className="sr-only"> – Based here</span>}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-nb-dim">Based here in {base}{areas.length > 1 ? ' and out along the route' : ''}. Not listed? Get in touch – {first} will tell you straight if it’s doable.</p>
            </div>
          </div>
        </section>

        {realReviews.length > 0 && (
          <section aria-labelledby="reviews-h" className="pb-14">
            <div className="mx-auto max-w-6xl px-5">
              <p className={nbKicker}>Word of mouth</p>
              <h2 id="reviews-h" className={nbH2}>What customers say</h2>
              <ul className="grid gap-6 md:grid-cols-2">
                {realReviews.map((r, i) => (
                  <li key={i} className={`${nbCard} p-6`}>
                    <div className="flex gap-0.5 text-pipe" aria-hidden="true">{Array.from({ length: 5 }, (_, k) => <Star key={k} className="size-5 fill-current stroke-nb-ink" />)}</div>
                    <blockquote className="mt-3 text-[19px] leading-[30px]">“{r.text}”</blockquote>
                    <p className="mt-3 font-nb-head text-[15px] font-semibold tracking-[0.1em] text-nb-dim uppercase">— {r.author}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <RecentWork photos={eng.branding.workPhotos ?? []} demo={demo} first={first} />

        <Faq faqs={faqs} />
      </main>
    </SiteShell>
  );
}
