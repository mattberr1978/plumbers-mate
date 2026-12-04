import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { canAccessFile } from '@/server/inbox';
import { getSessionEngineer } from '@/server/session';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join('/');
  const eng = await getSessionEngineer();
  const db = await getDb();
  if (!eng || !(await canAccessFile(db, eng.id, key))) return new Response('Not found', { status: 404 });
  const file = await getProviders(db).files.get(key);
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(file.data), { headers: { 'content-type': file.contentType, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox' } });
}
