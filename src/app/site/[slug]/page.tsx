import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { config } from '@/config';
import { formatHour } from '@/domain/time';
import { buildLocalBusinessJsonLd, displayNumber } from '@/server/site';
import { engineerForSite } from '@/server/site-data';
import EnquiryForm from '@/components/site/enquiry-form';
import { callHref } from '@/server/demo';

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
  };
}

const SERVICES = [
  { title: 'New boilers', body: 'Boiler replacements and upgrades, quoted from a quick visit or a few photos.', featured: true },
  { title: 'Breakdowns and repairs', body: 'No heating or hot water? Leave a message with your postcode and you’ll get a call back.' },
  { title: 'Boiler servicing', body: 'Annual services to keep your boiler safe, efficient and within warranty.' },
  { title: 'Landlord gas safety certificates', body: 'Gas safety checks and records for landlords and letting agents.' },
  { title: 'Plumbing', body: 'Leaks, taps, radiators, valves and general plumbing jobs.' },
];

function CallButton({ number, href, className = '' }: { number: string; href: string; className?: string }) {
  return (
    <a href={href} className={`inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-orange-600 px-6 text-lg font-bold text-white hover:bg-orange-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-300 ${className}`}>
      <span aria-hidden="true">📞</span> Call {displayNumber(number)}
    </a>
  );
}

export default async function EngineerSite({ params }: Props) {
  const { slug } = await params;
  const eng = await engineerForSite(slug);
  if (!eng) notFound();
  const first = eng.branding.ownerFirstName || eng.businessName;
  const callbackFrom = formatHour(eng.settings.callbackFrom);
  const jsonLd = buildLocalBusinessJsonLd(eng, siteUrl(eng));

  return (
    <div className="bg-white text-slate-700">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <div role="note" className="bg-red-50 px-4 py-2 text-center text-sm font-semibold text-red-800">
        Smell gas? Call the National Gas Emergency number <a className="underline" href="tel:08001119999">0800 111 999</a> now.
      </div>

      <header className="bg-slate-900 text-white">
        <div className="mx-auto max-w-5xl px-5 pb-12 pt-10 md:pb-20 md:pt-16">
          <p className="text-sm font-bold uppercase tracking-wider text-orange-400">Gas Safe registered · No. {eng.gasSafeNumber}</p>
          <h1 className="mt-3 text-4xl font-bold leading-tight md:text-5xl">{eng.businessName}</h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-200 md:text-xl">
            Boiler installs, servicing, repairs and landlord gas safety certificates across {eng.branding.areas.slice(0, 3).join(', ')} and nearby.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <CallButton number={eng.businessNumber} href={callHref(eng)} className="w-full sm:w-auto" />
            <a href="#enquiry" className="inline-flex min-h-14 items-center justify-center rounded-xl border border-slate-500 px-6 text-lg font-semibold text-white hover:bg-slate-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-300">
              Send an enquiry
            </a>
          </div>
        </div>
      </header>

      <section aria-labelledby="callback" className="border-b border-slate-200 bg-orange-50">
        <div className="mx-auto max-w-5xl px-5 py-6">
          <h2 id="callback" className="text-lg font-bold text-slate-900">On a job? You’ll still get an answer.</h2>
          <p className="mt-1">If {first} can’t pick up, leave a message or send the form – you’ll get a text straight away, and {first} will call you back after {callbackFrom}.</p>
        </div>
      </section>

      <main>
        <section aria-labelledby="services" className="mx-auto max-w-5xl px-5 py-12 md:py-20">
          <h2 id="services" className="text-2xl font-bold text-slate-900 md:text-3xl">What {first} can help with</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {SERVICES.map((s) => (
              <li key={s.title} className={`rounded-2xl border p-5 ${s.featured ? 'border-orange-300 bg-orange-50 sm:col-span-2' : 'border-slate-200 bg-white'}`}>
                <h3 className="text-lg font-bold text-slate-900">{s.title}</h3>
                <p className="mt-1">{s.body}</p>
                {s.featured && <a href="#enquiry" className="mt-3 inline-block font-semibold text-orange-700 underline">Ask for a boiler quote</a>}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="areas" className="bg-slate-50">
          <div className="mx-auto max-w-5xl px-5 py-12 md:py-16">
            <h2 id="areas" className="text-2xl font-bold text-slate-900 md:text-3xl">Areas covered</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {eng.branding.areas.map((a) => <li key={a} className="rounded-full border border-slate-300 bg-white px-4 py-2 font-medium">{a}</li>)}
            </ul>
            <p className="mt-3 text-slate-500">Not listed? Get in touch – {first} will tell you if it’s possible.</p>
          </div>
        </section>

        {eng.branding.reviews.length > 0 && (
          <section aria-labelledby="reviews" className="mx-auto max-w-5xl px-5 py-12 md:py-16">
            <h2 id="reviews" className="text-2xl font-bold text-slate-900 md:text-3xl">What customers say</h2>
            <ul className="mt-6 grid gap-4 md:grid-cols-2">
              {eng.branding.reviews.map((r, i) => (
                <li key={i} className="rounded-2xl border border-slate-200 p-5">
                  <blockquote className="text-lg">“{r.text}”</blockquote>
                  <p className="mt-2 text-sm font-semibold text-slate-500">— {r.author}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section id="enquiry" aria-labelledby="enquiry-h" className="scroll-mt-4 bg-slate-50">
          <div className="mx-auto max-w-2xl px-5 py-12 md:py-20">
            <h2 id="enquiry-h" className="text-2xl font-bold text-slate-900 md:text-3xl">Send an enquiry</h2>
            <p className="mt-2">Tell {first} what you need. You’ll get a text to confirm.</p>
            <div className="mt-6"><EnquiryForm slug={slug} first={first} callbackFrom={callbackFrom} /></div>
          </div>
        </section>
      </main>

      <footer className="bg-slate-900 text-slate-300">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-5 py-8 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>{eng.businessName} · Gas Safe registered No. {eng.gasSafeNumber}</p>
          <div className="flex gap-4">
            <a href={callHref(eng)} className="underline">{displayNumber(eng.businessNumber)}</a>
            <Link href={`/site/${eng.slug}/privacy`} className="underline">Privacy</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
