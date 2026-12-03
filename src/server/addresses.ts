import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { addressCache, addressLookups, type Engineer } from '@/db/schema';
import { londonDate } from '@/domain/time';
import type { AddressFinder, FoundAddress } from '@/providers/types';
import { isFeatureOn } from './features';

/** Houses found at a postcode are kept this long, so looking the same street up again costs nothing. */
export const ADDRESS_CACHE_DAYS = 30;
/** Assumed: at most this many paid lookups per engineer per day (cached ones don't count), so a bug can't run up a bill. */
export const DAILY_ADDRESS_LOOKUPS = 200;

export type FindAddressesResult = { ok: true; postcode: string; addresses: FoundAddress[] } | { ok: false; error: string };

const FULL_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;

/** "se129xx" and "SE12  9XX" both become "SE12 9XX"; anything that isn't a whole postcode is null. */
export function wholePostcode(raw: string): string | null {
  const t = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return FULL_POSTCODE.test(t) ? `${t.slice(0, -3)} ${t.slice(-3)}` : null;
}

/**
 * The houses at a postcode, for the "Find address" button. Uses the 30-day cache first; otherwise counts the lookup
 * against the engineer's daily limit and asks the provider. Never throws for Gary – he can always type it himself.
 */
export async function findAddresses(db: Db, eng: Engineer, raw: string, opts: { finder: AddressFinder; now?: Date; limit?: number }): Promise<FindAddressesResult> {
  if (!isFeatureOn(eng, 'addressFinder')) return { ok: false, error: 'The address finder is switched off – type the address in.' };
  const postcode = wholePostcode(raw ?? '');
  if (!postcode) return { ok: false, error: 'Type the whole postcode, like SE12 8AA.' };
  const now = opts.now ?? new Date();

  const fresh = new Date(now.getTime() - ADDRESS_CACHE_DAYS * 24 * 60 * 60 * 1000);
  const [cached] = await db.select().from(addressCache).where(and(eq(addressCache.postcode, postcode), gt(addressCache.fetchedAt, fresh)));
  if (cached) return { ok: true, postcode, addresses: cached.addresses };

  const limit = opts.limit ?? DAILY_ADDRESS_LOOKUPS;
  const day = londonDate(now);
  const allowed = await withTenant(db, eng.id, async (tx) => {
    const [row] = await tx
      .insert(addressLookups)
      .values({ engineerId: eng.id, day, count: 1 })
      .onConflictDoUpdate({ target: [addressLookups.engineerId, addressLookups.day], set: { count: sql`${addressLookups.count} + 1` }, setWhere: sql`${addressLookups.count} < ${limit}` })
      .returning({ count: addressLookups.count });
    return !!row;
  });
  if (!allowed) return { ok: false, error: `That’s ${limit} address lookups today – type this one in yourself.` };

  let addresses: FoundAddress[];
  try {
    addresses = (await opts.finder.find(postcode)).map((a) => ({ line1: a.line1, line2: a.line2 ?? '', town: a.town ?? '', postcode: a.postcode || postcode }));
  } catch {
    return { ok: false, error: 'Couldn’t look that up just now – type the address in yourself.' };
  }
  await db
    .insert(addressCache)
    .values({ postcode, addresses, fetchedAt: now })
    .onConflictDoUpdate({ target: addressCache.postcode, set: { addresses, fetchedAt: now } });
  return { ok: true, postcode, addresses };
}
