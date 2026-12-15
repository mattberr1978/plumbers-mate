import { getDb } from '@/db/client';
import { routeDayCsv } from '@/server/route-day';
import { getSessionEngineer } from '@/server/session';

export const dynamic = 'force-dynamic';

/** RD: the day's results as a CSV download, to send back to whoever sent the list. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const eng = await getSessionEngineer();
  if (!eng) return new Response('Not found', { status: 404 });
  const out = await routeDayCsv(await getDb(), eng, (await params).id);
  if (!out) return new Response('Not found', { status: 404 });
  return new Response(out.csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${out.name}"`, 'cache-control': 'private, no-store' } });
}
