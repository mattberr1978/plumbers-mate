import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { formatHour, systemClock } from '@/domain/time';
import { usualStart } from '@/domain/availability';
import { buildLocalBusinessJsonLd, jsonLdHtml } from '@/server/site';
import { areaFromSlug, areaUrl, engineerForSite, siteStatusLine } from '@/server/site-data';
import { callHref } from '@/server/demo';
import { CallButton, SecondaryButton } from '@/components/site/buttons';
import { SiteShell } from '@/components/site/site-chrome';
import { nbH2, nbKicker } from '@/components/site/notebook';
import PipeRun from '@/components/site/pipe-run';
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
    <SiteShell eng={eng} call={call} first={first} status={status} home={home}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <main id="top">
        <section className="nb-dark relative overflow-hidden bg-van pt-8 pb-[72px] text-white after:absolute after:inset-x-0 after:bottom-[22px] after:h-3.5 after:bg-pipe">
          <div className="mx-auto max-w-6xl px-5">
            <Link href={home} className="inline-flex min-h-11 items-center gap-1.5 font-nb-head text-[17px] font-semibold tracking-[0.08em] text-on-van uppercase underline underline-offset-4 hover:text-white">
              <ArrowLeft className="size-4" aria-hidden="true" /> {eng.businessName} home
            </Link>
            <h1 className="mt-4 font-nb-head text-[clamp(52px,10vw,104px)] leading-[0.9] font-extrabold uppercase">Gas engineer <span className="text-pipe">in {area}</span></h1>
            <p className="mt-[18px] max-w-[46ch] text-[19px] leading-[1.5] text-on-van">
              {area === base
                ? `${first} is a Gas Safe registered engineer based right here in ${area}.`
                : `${first} is a Gas Safe registered engineer based in ${base} and covers ${area}.`}{' '}
              New boilers, boiler services, breakdowns and landlord gas safety certificates – one local engineer, so the person you speak to is the person who turns up.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <SecondaryButton href="#enquiry" quote>Get a boiler quote</SecondaryButton>
              <CallButton number={eng.businessNumber} href={call} tone="outline" />
            </div>
          </div>
        </section>

        <section className="py-14">
          <div className="mx-auto grid max-w-6xl items-start gap-12 px-5 lg:grid-cols-2 lg:gap-10">
            <div id="services" className="scroll-mt-24">
              <p className={nbKicker}>The pipe run</p>
              <h2 className={nbH2}>What {first} does in {area}</h2>
              <PipeRun first={first} />
            </div>
            <EnquirySection eng={eng} first={first} after={after} call={call} />
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
