import { getDb } from '@/db/client';
import { healthDetailRequest } from '@/server/health';

export const dynamic = 'force-dynamic';

/** Database, disk, backups, timers and error counts. Needs the admin password; Render must never use this one. */
export async function GET(req: Request) {
  return healthDetailRequest(await getDb(), req);
}
