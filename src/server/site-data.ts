import { getDb } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { findEngineerByDomain, findEngineerBySlug } from './enquiries';

/** The site route param is a slug, or a custom domain rewritten in by middleware. */
export async function engineerForSite(slugOrHost: string): Promise<Engineer | null> {
  const db = await getDb();
  const key = decodeURIComponent(slugOrHost).toLowerCase();
  return (await findEngineerBySlug(db, key)) ?? (await findEngineerByDomain(db, key.replace(/:\d+$/, '').replace(/^www\./, '')));
}
