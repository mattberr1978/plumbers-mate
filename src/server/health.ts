import { sql } from 'drizzle-orm';
import type { Db } from '@/db/client';

/** Read-only check for uptime monitors: the app runs and the database answers. */
export async function checkHealth(db: Db): Promise<{ ok: boolean }> {
  try {
    await db.execute(sql`SELECT 1`);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
