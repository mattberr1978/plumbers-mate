import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BadgeCheck, CalendarClock, CheckCircle2, ClipboardCheck, Flame, House, MapPin, MessageSquareText, PhoneCall, Star, Wrench, Camera, ShieldAlert } from 'lucide-react';
import { config } from '@/config';
import { formatHour } from '@/domain/time';
import { usualStart } from '@/domain/availability';
import { buildLocalBusinessJsonLd, displayNumber } from '@/server/site';
import { engineerForSite } from '@/server/site-data';
import { callHref, isDemo } from '@/server/demo';
import { isFeatureOn } from '@/server/features';
import EnquiryForm from '@/components/site/enquiry-form';
import FlameMark from '@/components/site/flame-mark';
import { CallButton, SecondaryButton } from '@/components/site/buttons';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

const siteUrl = (eng: { slug: string; domain: string | null }) => (eng.domain ? `https://${eng.domain}` : `${config().APP_URL}/site/${eng.slug}`);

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
  const placeholderReviews = eng.branding.reviews.length - realReviews.length;

  return (
    <div className="bg-cream pb-20 font-sans text-[17px] leading-[27px] text-body md:pb-0">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <div role="note" className="flex items-center justify-center gap-2 bg-[#fef2f2] px-4 py-2 text-center text-[15px] font-semibold text-[#991b1b]">
        <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
        <span>Smell gas? Call the National Gas Emergency number <a className="underline underline-offset-2" href="tel:08001119999">0800 111 999</a> now.</span>
      </div>

      <header className="sticky top-0 z-20 border-b border-line bg-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <a href="#top" className="flex items-center gap-3">
            {eng.branding.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- a small SVG; next/image adds nothing here
              <img src={eng.branding.logoUrl} alt={eng.businessName} width={162} height={44} className="h-11 w-auto" />
            ) : (
              <>
                <FlameMark className="size-10" />
                <span className="font-display text-xl font-extrabold tracking-[-0.02em] text-ink">{eng.businessName}</span>
              </>
            )}
          </a>
          <nav aria-label="Main" className="hidden items-center gap-6 text-[15px] font-semibold text-ink md:flex">
            <a href="#services" className="hover:text-primary">Services</a>
            <a href="#areas" className="hover:text-primary">Areas</a>
            <a href="#enquiry" className="hover:text-primary">Enquire</a>
          </nav>
          <span className="hidden sm:block"><CallButton number={eng.businessNumber} href={call} size="sm" /></span>
        </div>
      </header>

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
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <CallButton number={eng.businessNumber} href={call} />
                <SecondaryButton href="#enquiry" onInk>Get a boiler quote</SecondaryButton>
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
                <a href="#enquiry" className="mt-7 inline-flex min-h-12 items-center rounded-md bg-ink px-5 font-bold text-cream hover:bg-ink/90 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-accent focus-visible:ring-offset-2">Ask for a boiler quote</a>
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
              {demo && (
                <div className="mt-8 grid aspect-[4/3] place-items-center rounded-lg border-2 border-dashed border-line bg-paper text-center text-muted">
                  <div><Camera className="mx-auto size-8" aria-hidden="true" /><p className="mt-2 text-[15px]">Photo of {first} and the van goes here<br /><span className="text-[13px]">(only shown in the demo)</span></p></div>
                </div>
              )}
            </div>
            <div className="self-start rounded-lg border border-line bg-paper p-7">
              <h2 id="areas-h" className="font-display text-[28px] leading-[34px] font-extrabold tracking-[-0.02em] text-ink">Areas covered</h2>
              <p className="mt-2 text-muted">Based in {areas[0]}, covering:</p>
              <ul aria-label="Areas covered" className="mt-5 flex flex-wrap gap-2">
                {areas.map((a, i) => (
                  <li key={a} className={`inline-flex items-center gap-1.5 text-[15px] font-semibold text-ink ${i === 0 ? 'border-b-2 border-primary pb-0.5' : ''}`}>
                    <MapPin className="size-4 text-primary" aria-hidden="true" />{a}{i === 0 && <span className="font-normal text-muted"> · Based here</span>}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-[15px] text-muted">Not listed? Get in touch – {first} will tell you straight if it’s doable.</p>
            </div>
          </div>
        </section>

        {(realReviews.length > 0 || (demo && placeholderReviews > 0)) && (
          <section aria-labelledby="reviews-h" className="bg-ink text-cream">
            <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
              <h2 id="reviews-h" className="font-display text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] md:text-[40px] md:leading-[46px]">What customers say</h2>
              <ul className="mt-8 grid gap-5 md:grid-cols-2">
                {(realReviews.length ? realReviews : eng.branding.reviews).map((r, i) => (
                  <li key={i} className={`rounded-lg p-6 ${realReviews.length ? 'bg-white/5 ring-1 ring-white/10' : 'border-2 border-dashed border-white/25'}`}>
                    {realReviews.length > 0 && <div className="flex gap-0.5 text-accent" aria-hidden="true">{Array.from({ length: 5 }, (_, k) => <Star key={k} className="size-4 fill-current" />)}</div>}
                    <blockquote className="mt-3 text-[19px] leading-[30px]">{realReviews.length ? `“${r.text}”` : r.text}</blockquote>
                    <p className="mt-3 text-[15px] font-semibold text-on-ink-muted">— {r.author}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Contact: reassurance + form */}
        <section id="enquiry" aria-labelledby="enquiry-h" className="scroll-mt-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[0.8fr_1.2fr] md:py-24">
            <div>
              <p className={`${eyebrow} text-primary`}>Get in touch</p>
              <h2 id="enquiry-h" className={`mt-2 ${h2}`}>Tell {first} what you need</h2>
              <p className="mt-4 max-w-prose">Fill in the form and you’ll get a text to confirm. {first} calls back after {after}.</p>
              <div className="mt-6 rounded-lg border border-line bg-paper p-5">
                <p className="font-bold text-ink">Rather talk?</p>
                <p className="mt-1 text-[15px] text-muted">If {first} can’t answer, leave a message – it goes straight to him.</p>
                <CallButton number={eng.businessNumber} href={call} className="mt-4 w-full" />
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper p-6 shadow-card md:p-8">
              <EnquiryForm slug={slug} first={first} callbackFrom={after} askHeardAbout={isFeatureOn(eng, 'heardAbout')} boilerPhotos={isFeatureOn(eng, 'boilerPhotos')} />
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-ink text-on-ink-muted">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 text-[15px] md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            {eng.branding.markUrl
              // eslint-disable-next-line @next/next/no-img-element -- a small SVG
              ? <img src={eng.branding.markUrl} alt="" width={32} height={32} className="size-8" />
              : <FlameMark className="size-8" />}
            <p><span className="font-display font-bold text-cream">{eng.businessName}</span> · Gas Safe registered No. {eng.gasSafeNumber}</p>
          </div>
          <div className="flex gap-5">
            <a href={call} className="underline underline-offset-2 hover:text-cream">{displayNumber(eng.businessNumber)}</a>
            <Link href={`/site/${eng.slug}/privacy`} className="underline underline-offset-2 hover:text-cream">Privacy</Link>
          </div>
        </div>
      </footer>

      {/* Mobile: call and enquire always within thumb reach */}
      <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2 border-t border-line bg-cream/95 p-3 backdrop-blur md:hidden">
        <CallButton number={eng.businessNumber} href={call} size="sm" className="w-full" />
        <a href="#enquiry" className="inline-flex min-h-11 items-center justify-center rounded-md border-[1.5px] border-ink font-semibold text-ink">Send enquiry</a>
      </div>
    </div>
  );
}
