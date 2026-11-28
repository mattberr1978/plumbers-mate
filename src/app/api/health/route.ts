import { getDb } from '@/db/client';
import { checkHealth } from '@/server/health';

export const dynamic = 'force-dynamic';

export async function GET() {
  const res = await checkHealth(await getDb());
  return Response.json(res, { status: res.ok ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
