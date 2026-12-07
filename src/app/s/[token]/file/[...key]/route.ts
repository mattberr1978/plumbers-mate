import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { viewerCanSeeFile } from '@/server/job-viewers';

export const dynamic = 'force-dynamic';

/** L4: the photos Gary chose to show on this viewer's page – never anything else of his. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; key: string[] }> }) {
  const { token, key: parts } = await params;
  const key = parts.join('/');
  const db = await getDb();
  if (!(await viewerCanSeeFile(db, token, key, systemClock))) return new Response('Not found', { status: 404 });
  const file = await getProviders(db).files.get(key);
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(file.data), { headers: { 'content-type': file.contentType, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox', 'referrer-policy': 'no-referrer' } });
}
