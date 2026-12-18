import { getDb } from '@/db/client';
import { parsePeriod } from '@/domain/accountant';
import { systemClock } from '@/domain/time';
import { accountantPdf, canExport } from '@/server/accountant';
import { getSessionEngineer } from '@/server/session';

export const dynamic = 'force-dynamic';

/** X1: the one-page summary for the accountant (invoiced, paid, unpaid). */
export async function GET(req: Request) {
  const eng = await getSessionEngineer();
  const period = parsePeriod(new URL(req.url).searchParams.get('period'));
  if (!eng || !canExport(eng) || !period) return new Response('Not found', { status: 404 });
  const { pdf, fileName } = await accountantPdf(await getDb(), eng, period, systemClock);
  return new Response(Buffer.from(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${fileName}"`, 'cache-control': 'private, no-store' } });
}
