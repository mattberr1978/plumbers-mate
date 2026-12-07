/** L1: another trade on one of the engineer's jobs, by private link. Pure rules only. */

export const TRADES = ['Builder', 'Electrician', 'Plasterer', 'Plumber', 'Roofer', 'Other'] as const;
export type Trade = (typeof TRADES)[number];

/** Most guests one job can have at once. */
export const MAX_GUESTS = 5;
/** How long a guest's link keeps working after the job is marked done. */
export const LINK_DAYS_AFTER_DONE = 30;

const DAY_MS = 86_400_000;

/** A link works until Gary removes the guest, or 30 days after the job is done. */
export function guestLinkLive(g: { revokedAt: Date | null }, jobDoneAt: Date | null, now: Date): boolean {
  if (g.revokedAt) return false;
  if (jobDoneAt && now.getTime() - jobDoneAt.getTime() > LINK_DAYS_AFTER_DONE * DAY_MS) return false;
  return true;
}

/**
 * What a guest sees of the address: the street (the part starting with a house number, else the first part)
 * and the postcode. Flat numbers, town and the rest are left out.
 */
export function streetAndPostcode(address: string | null, postcode: string | null): string {
  const parts = (address ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const street = parts.find((s) => /^\d+[a-z]?\s/i.test(s)) ?? parts[0] ?? '';
  return [street, postcode?.trim() ?? ''].filter(Boolean).join(', ');
}

/** "Bob Builder (Builder)" – how a guest is named on updates. */
export function guestLabel(g: { name: string; trade: string }): string {
  return `${g.name} (${g.trade})`;
}

function ago(from: Date, now: Date): string {
  const mins = Math.max(0, Math.round((now.getTime() - from.getTime()) / 60_000));
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Where a guest is up to, for Gary's list: Invited / Updated 2h ago / Done ✓. */
export function guestStatus(g: { doneAt: Date | null }, lastUpdateAt: Date | null, now: Date): string {
  if (g.doneAt) return 'Done ✓';
  if (lastUpdateAt) return `Updated ${ago(lastUpdateAt, now)}`;
  return 'Invited';
}
