import { config } from '@/config';
import { getDb } from '@/db/client';
import type { Engineer } from '@/db/schema';
import type { EngineerSettings } from '@/domain/types';
import { callStatus, isWorkday, promise, statusLabel } from '@/domain/availability';
import { findEngineerByDomain, findEngineerBySlug } from './enquiries';

/** The site route param is a slug, or a custom domain rewritten in by middleware. */
export async function engineerForSite(slugOrHost: string): Promise<Engineer | null> {
  const db = await getDb();
  const key = decodeURIComponent(slugOrHost).toLowerCase();
  return (await findEngineerBySlug(db, key)) ?? (await findEngineerByDomain(db, key.replace(/:\d+$/, '').replace(/^www\./, '')));
}

/** The engineer's website address: their own domain, or the app's /site/<slug>. */
export const siteUrl = (eng: { slug: string; domain: string | null }) => (eng.domain ? `https://${eng.domain}` : `${config().APP_URL}/site/${eng.slug}`);

/** An area page's address. Custom domains only map "/" and "/privacy", so area pages keep the /site/<slug>/ path there too. */
export const areaUrl = (eng: { slug: string; domain: string | null }, area: string) =>
  `${eng.domain ? `https://${eng.domain}` : config().APP_URL}/site/${eng.slug}/${areaSlug(area)}`;

export type SiteStatusTone = 'free' | 'busy' | 'away';

/** The live line under the website hero, from the engineer's real hours (W2). */
export function siteStatusLine(now: Date, s: EngineerSettings, first: string): { text: string; tone: SiteStatusTone } {
  const st = callStatus(now, s);
  if (st.reason === 'away') return { text: statusLabel(now, s).text, tone: 'away' };
  if (st.ringThrough) return { text: `${first}’s free to talk now`, tone: 'free' };
  const when = promise(now, s);
  const stillToday = when.endsWith('today') || when === 'as soon as possible' || st.reason === 'busy';
  const lead = stillToday ? `${first}’s on a job` : isWorkday(now, s) ? `${first}’s finished for today` : `${first}’s off today`;
  return { text: `${lead} – he’ll call you back ${when.replace(/^(after .+) today$/, '$1')}`, tone: 'busy' };
}

/** "Hither Green" → "hither-green": one page per area at /site/<slug>/<area>. */
export function areaSlug(area: string): string {
  return area.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function areaFromSlug(areas: string[], slug: string): string | null {
  const key = decodeURIComponent(slug).toLowerCase();
  return areas.find((a) => areaSlug(a) === key) ?? null;
}

const listOf = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '');

/**
 * What customers ask (and Google's AI answers pick up).
 * Assumed: price questions ("Do you do free boiler quotes?") stay out until Gary answers the `free-quotes` question.
 */
export function siteFaqs({ first, areas, gasSafeNumber }: { first: string; areas: string[]; gasSafeNumber: string }): { q: string; a: string }[] {
  return [
    { q: 'How long does a boiler service take?', a: `About an hour. ${first} checks the boiler is working safely and efficiently, cleans what needs cleaning and tells you if anything needs attention.` },
    { q: 'How often do I need a landlord gas safety certificate?', a: 'Landlords need a gas safety check every 12 months by a Gas Safe registered engineer. Tenants must get a copy of the record within 28 days of the check, and you keep it for at least 2 years.' },
    { q: 'What areas do you cover?', a: `${areas.length ? listOf(areas) : 'Local areas'}. Not listed? Get in touch – ${first} will tell you straight if it’s doable.` },
    { q: 'Are you Gas Safe registered?', a: `Yes – Gas Safe registration No. ${gasSafeNumber}. You can check it on the Gas Safe Register.` },
    { q: 'What should I do if I smell gas?', a: 'Call the National Gas Emergency number 0800 111 999 straight away, open doors and windows, and don’t use switches or flames.' },
  ];
}
