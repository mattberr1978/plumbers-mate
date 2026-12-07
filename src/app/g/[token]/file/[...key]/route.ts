import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { guestCanSeeFile } from '@/server/guests';

export const dynamic = 'force-dynamic';

/** L1: a guest's photos – only the ones on their own job page, never anything else of Gary's. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; key: string[] }> }) {
  const { token, key: parts } = await params;
  const key = parts.join('/');
  const db = await getDb();
  if (!(await guestCanSeeFile(db, token, key, systemClock))) return new Response('Not found', { status: 404 });
  const file = await getProviders(db).files.get(key);
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(file.data), { headers: { 'content-type': file.contentType, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox', 'referrer-policy': 'no-referrer' } });
}
