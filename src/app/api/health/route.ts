import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { checkAlertsSoon, checkHealth, runAlerts } from '@/server/health';

export const dynamic = 'force-dynamic';

export async function GET() {
  const db = await getDb();
  const res = await checkHealth(db);
  checkAlertsSoon(() => runAlerts(db, getProviders(db)));
  return Response.json(res, { status: res.ok ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
