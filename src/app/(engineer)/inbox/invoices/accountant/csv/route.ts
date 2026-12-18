import { getDb } from '@/db/client';
import { parsePeriod } from '@/domain/accountant';
import { systemClock } from '@/domain/time';
import { accountantCsv, canExport } from '@/server/accountant';
import { getSessionEngineer } from '@/server/session';

export const dynamic = 'force-dynamic';

/** X1: the invoices in a month or tax year as a spreadsheet (CSV). */
export async function GET(req: Request) {
  const eng = await getSessionEngineer();
  const period = parsePeriod(new URL(req.url).searchParams.get('period'));
  if (!eng || !canExport(eng) || !period) return new Response('Not found', { status: 404 });
  const { csv, fileName } = await accountantCsv(await getDb(), eng, period, systemClock);
  // A byte-order mark so Excel reads the £ sign properly.
  return new Response(`﻿${csv}`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${fileName}"`, 'cache-control': 'private, no-store' } });
}
