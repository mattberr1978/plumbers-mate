export const SLUG_RE = /^[a-z0-9-]{2,60}$/;
export const REWARD_COPY = 'Introduce a trade who joins and you get a month free for each one.';
export const CONSENT_COPY = 'We’ll text you about Plumbers Mate. Reply STOP any time.';
export const TRADES = ['Gas engineer', 'Plumber', 'Electrician', 'Builder', 'Other'] as const;
export const SOURCES = ['job_link', 'website', 'document', 'direct'] as const;
export type LeadSource = (typeof SOURCES)[number];
export const STATUSES = ['new', 'contacted', 'joined', 'not_interested'] as const;
export type LeadStatus = (typeof STATUSES)[number];

/** Spam caps (same as the website form). */
export const LEADS_MAX_PER_HOUR = 20;
export const LEADS_MAX_PER_PHONE_PER_DAY = 3;

export const validSlug = (s: string | null | undefined): s is string => !!s && SLUG_RE.test(s);

/** First referrer wins: the cookie from their first visit, else the link they're on now. Bad values are ignored. */
export function pickReferrer(cookieRef: string | null, queryRef: string | null): string | null {
  if (validSlug(cookieRef)) return cookieRef;
  if (validSlug(queryRef)) return queryRef;
  return null;
}

export const asSource = (s: string | null | undefined): LeadSource => (SOURCES as readonly string[]).includes(s ?? '') ? (s as LeadSource) : 'direct';
export const SOURCE_LABEL: Record<LeadSource, string> = { job_link: 'job link', website: 'website', document: 'document', direct: 'direct' };

/** What the introducing engineer sees against a lead. */
export function leadStatusLabel(status: string, rewardGiven: boolean): string {
  if (status === 'joined') return rewardGiven ? 'Joined – reward given ✓' : 'Joined';
  if (status === 'contacted') return 'Matt has been in touch';
  if (status === 'not_interested') return 'Not for them';
  return 'Asked to try it';
}
