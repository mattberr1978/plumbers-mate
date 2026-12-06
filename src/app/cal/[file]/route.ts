import { getDb } from '@/db/client';
import { config } from '@/config';
import { systemClock } from '@/domain/time';
import { calendarFeed, findEngineerByCalendarSecret } from '@/server/calendar';

export const dynamic = 'force-dynamic';

/** /cal/<secret>.ics – the private calendar feed. Anyone with the link can read it, so a wrong or old secret looks like a missing page. */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!file.endsWith('.ics')) return new Response('Not found', { status: 404 });
  const db = await getDb();
  const eng = await findEngineerByCalendarSecret(db, file.slice(0, -4));
  const ics = eng ? await calendarFeed(db, eng, systemClock, config().APP_URL) : null;
  if (!ics) return new Response('Not found', { status: 404 });
  return new Response(ics, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } });
}
