import type { Engineer } from '@/db/schema';

/** Who processes customers' details, for the privacy notice. */
export function dataProcessors(claudeReaderOn: boolean): string[] {
  return [
    'our phone and text message provider (to take calls and send texts)',
    'our website and database host',
    ...(claudeReaderOn ? ['Anthropic (its Claude AI reads messages to summarise them for the engineer; it is not used to contact you)'] : []),
  ];
}

export function buildLocalBusinessJsonLd(eng: Engineer, url: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Plumber',
    name: eng.businessName,
    telephone: eng.businessNumber,
    url,
    areaServed: eng.branding.areas.map((name) => ({ '@type': 'Place', name })),
    description: `Gas Safe registered engineer (No. ${eng.gasSafeNumber}): boiler installs, servicing, repairs, landlord gas safety certificates and plumbing.`,
  };
}

/** 07700 900100 style for display. */
export function displayNumber(e164: string): string {
  if (!e164.startsWith('+44')) return e164;
  const n = `0${e164.slice(3)}`;
  return n.startsWith('07') ? `${n.slice(0, 5)} ${n.slice(5)}` : n.startsWith('02') ? `${n.slice(0, 3)} ${n.slice(3, 7)} ${n.slice(7)}` : n;
}
