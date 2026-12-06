import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BadgeCheck, CheckCircle2 } from 'lucide-react';
import { formatHour, systemClock } from '@/domain/time';
import { usualStart } from '@/domain/availability';
import { buildLocalBusinessJsonLd, jsonLdHtml } from '@/server/site';
import { areaFromSlug, areaUrl, engineerForSite, siteStatusLine } from '@/server/site-data';
import { callHref } from '@/server/demo';
import { CallButton, SecondaryButton } from '@/components/site/buttons';
import MobileBar from '@/components/site/mobile-bar';
import { GasEmergencyNote, SiteFooter, SiteHeader } from '@/components/site/site-chrome';
import StatusLine from '@/components/site/status-line';
import EnquirySection from '@/components/site/enquiry-section';

/* One page per area covered (W2), e.g. /site/gary-gas/lewisham – for "gas engineer Lewisham" searches. */

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string; area: string }> };

async function load(params: Props['params']) {
  const { slug, area: areaParam } = await params;
  const eng = await engineerForSite(slug);
  const area = eng && areaFromSlug(eng.branding.areas, areaParam);
  return eng && area ? { eng, area } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  if (!found) return {};
  const { eng, area } = found;
  const title = `Gas engineer in ${area} – ${eng.businessName}`;
  const description = `Boiler installs, servicing, repairs and landlord gas safety certificates in ${area}. Gas Safe registered No. ${eng.gasSafeNumber}.`;
  return { title, description, alternates: { canonical: areaUrl(eng, area) }, openGraph: { type: 'website', locale: 'en_GB', siteName: eng.businessName, title, description, url: areaUrl(eng, area) } };
}

export default async function AreaPage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  const { eng, area } = found;
  const first = eng.branding.ownerFirstName || eng.businessName;
  const base = eng.branding.areas[0];
  const after = formatHour(usualStart(eng.settings) ?? eng.settings.callbackFrom);
  const call = callHref(eng);
  const home = `/site/${eng.slug}`;
  const status = siteStatusLine(systemClock.now(), eng.settings, first);
  const jsonLd = buildLocalBusinessJsonLd(eng, areaUrl(eng, area));

  return (
    <div data-site className="bg-cream pb-20 font-sans text-[17px] leading-[27px] text-body md:pb-0">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <GasEmergencyNote />
      <SiteHeader eng={eng} call={call} first={first} home={home} />

      <main id="top">
        <section className="bg-ink text-cream">
          <div className="mx-auto max-w-3xl px-5 py-14 md:py-20">
            <Link href={home} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-on-ink-muted underline underline-offset-4 hover:text-cream">
              <ArrowLeft className="size-4" aria-hidden="true" /> {eng.businessName} home
            </Link>
            <p className="mt-4 flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.08em] text-accent">
              <BadgeCheck className="size-4" aria-hidden="true" /> Gas Safe registered · No. {eng.gasSafeNumber}
            </p>
            <h1 className="mt-4 font-display text-[40px] leading-[44px] font-extrabold tracking-[-0.025em] md:text-[56px] md:leading-[60px]">Gas engineer in {area}</h1>
            <p className="mt-5 max-w-prose text-[19px] leading-[30px] text-on-ink-muted">
              {area === base
                ? `${first} is a Gas Safe registered engineer based right here in ${area}.`
                : `${first} is a Gas Safe registered engineer based in ${base} and covers ${area}.`}{' '}
              New boilers, boiler services, breakdowns and landlord gas safety certificates – one local engineer, so the person you speak to is the person who turns up.
            </p>
            <StatusLine {...status} />
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <CallButton number={eng.businessNumber} href={call} />
              <SecondaryButton href="#enquiry" onInk quote>Get a boiler quote</SecondaryButton>
            </div>
          </div>
        </section>

        <section aria-labelledby="area-services-h">
          <div className="mx-auto max-w-3xl px-5 py-14">
            <h2 id="area-services-h" className="font-display text-[28px] leading-[34px] font-extrabold tracking-[-0.02em] text-ink">What {first} does in {area}</h2>
            <ul className="mt-6 space-y-3">
              {['New boilers and replacements – quote from a quick visit or a few photos', 'Yearly boiler servicing', 'Breakdowns and repairs', 'Landlord gas safety certificates', 'General plumbing'].map((t) => (
                <li key={t} className="flex gap-3"><CheckCircle2 className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" /><span className="text-ink">{t}</span></li>
              ))}
            </ul>
          </div>
        </section>

        <EnquirySection eng={eng} first={first} after={after} call={call} />
      </main>

      <SiteFooter eng={eng} call={call} />
      <MobileBar first={first} callHref={call} number={eng.businessNumber} />
    </div>
  );
}
