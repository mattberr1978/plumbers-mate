'use server';

import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { findAddresses, type FindAddressesResult } from '@/server/addresses';
import { getSessionEngineer } from '@/server/session';

/** The "Find address" button on every address (A2). Signed-in engineers only; the flag is checked in findAddresses. */
export async function findAddressesAction(postcode: string): Promise<FindAddressesResult> {
  const eng = await getSessionEngineer();
  if (!eng) return { ok: false, error: 'Please sign in again.' };
  const db = await getDb();
  return findAddresses(db, eng, typeof postcode === 'string' ? postcode : '', { finder: getProviders(db).addresses });
}
