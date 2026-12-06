import type { Engineer } from '@/db/schema';

/** Who processes customers' details, for the privacy notice. */
export function dataProcessors(claudeReaderOn: boolean): string[] {
  return [
    'our phone and text message provider (to take calls and send texts)',
    'our website and database host',
    ...(claudeReaderOn ? ['Anthropic (its Claude AI reads messages to summarise them for the engineer; it is not used to contact you)'] : []),
  ];
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function buildLocalBusinessJsonLd(eng: Engineer, url: string) {
  // Only the outward part of the postcode: a one-man band's base is often his home.
  const outward = eng.basePostcode.trim().toUpperCase().split(/\s+/)[0];
  return {
    '@context': 'https://schema.org',
    '@type': 'Plumber',
    name: eng.businessName,
    telephone: eng.businessNumber,
    url,
    areaServed: eng.branding.areas.map((name) => ({ '@type': 'Place', name })),
    description: `Gas Safe registered engineer (No. ${eng.gasSafeNumber}): boiler installs, servicing, repairs, landlord gas safety certificates and plumbing.`,
    identifier: { '@type': 'PropertyValue', propertyID: 'Gas Safe Register', value: eng.gasSafeNumber },
    address: { '@type': 'PostalAddress', ...(eng.branding.areas[0] ? { addressLocality: eng.branding.areas[0] } : {}), postalCode: outward, addressCountry: 'GB' },
    openingHoursSpecification: eng.settings.answeringHours
      .filter((w) => w.days.length > 0)
      .map((w) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: [...w.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_NAMES[d]), opens: w.from, closes: w.to })),
  };
}

export function buildFaqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
}

/** Safe to drop into a <script type="application/ld+json">. */
export const jsonLdHtml = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

/** 07700 900100 style for display. */
export function displayNumber(e164: string): string {
  if (!e164.startsWith('+44')) return e164;
  const n = `0${e164.slice(3)}`;
  return n.startsWith('07') ? `${n.slice(0, 5)} ${n.slice(5)}` : n.startsWith('02') ? `${n.slice(0, 3)} ${n.slice(3, 7)} ${n.slice(7)}` : n;
}
