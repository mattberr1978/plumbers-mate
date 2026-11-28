import { config } from '@/config';
import type { Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { issueSession } from './auth';
import { findEngineerById } from './enquiries';

/** Demo mode = fake phone/SMS providers. Shortcuts below exist only to make demos smooth. */
export function isDemo(): boolean {
  return config().PROVIDERS === 'fake';
}

/** Demo only: log straight into an engineer's inbox, skipping the texted code. */
export async function demoLogin(db: Db, engineerId: string): Promise<string | null> {
  if (!isDemo()) return null;
  if (!/^[0-9a-f-]{36}$/i.test(engineerId)) return null;
  const eng = await findEngineerById(db, engineerId);
  return eng ? issueSession(eng.id) : null;
}

/** Where the website's call buttons go: the phone simulator in demo mode, a real phone call otherwise. */
export function callHref(eng: Pick<Engineer, 'slug' | 'businessNumber'>): string {
  return isDemo() ? `/admin/sim?engineer=${encodeURIComponent(eng.slug)}` : `tel:${eng.businessNumber}`;
}
