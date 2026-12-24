import { config } from '@/config';
import { requestContext } from '@/server/http';
import { runReviewRequests } from '@/server/reviews';
import { runInvoiceReminders } from '@/server/invoices';
import { runCertReminders } from '@/server/reminders';
import { runBookingReminders } from '@/server/booking-reminders';
import { runWeeklyReport } from '@/server/weekly-report';
import { runDigest, runRetention, runRouteRetention } from '@/server/digest';
import { backupPassphrase, makeBackup } from '@/server/backup';
import { BackupError } from '@/server/backup-file';
import { runAlerts } from '@/server/health';
import { recordError, timerRan } from '@/server/ops';

export const dynamic = 'force-dynamic';

async function run(job: string, req: Request): Promise<Response> {
  const { db, p, clock } = await requestContext(req);
  if (job === 'digest') return new Response(`Digest: ${await runDigest(db, p, clock)} sent`);
  if (job === 'retention') return new Response(`Retention: ${await runRetention(db, p, clock)} files deleted, ${await runRouteRetention(db, p, clock)} list addresses removed`);
  if (job === 'reviews') return new Response(`Reviews: ${await runReviewRequests(db, p, clock)} sent`);
  if (job === 'invoice-reminders') return new Response(`Invoice reminders: ${await runInvoiceReminders(db, p, clock)} sent`);
  if (job === 'cert-reminders') return new Response(`Certificate reminders: ${await runCertReminders(db, p, clock)} sent`);
  if (job === 'booking-reminders') return new Response(`Booking reminders: ${await runBookingReminders(db, p, clock)} sent`);
  if (job === 'weekly-report') return new Response(`Weekly report: ${await runWeeklyReport(db, p, clock)} sent`);
  if (job === 'backup') {
    // The demo has nothing worth backing up; on the live copy a missing passphrase must show as a failed run.
    if (!backupPassphrase() && config().PROVIDERS === 'fake') return new Response('Backup: not set up on the demo');
    return new Response(`Backup: ${((await makeBackup(db)).size / 1024 / 1024).toFixed(1)}MB saved`);
  }
  if (job === 'alerts') return new Response(`Alerts: ${(await runAlerts(db, p)) ? 1 : 0} sent`);
  return new Response('Not found', { status: 404 });
}

async function handle(req: Request, { params }: { params: Promise<{ job: string }> }) {
  if (req.headers.get('authorization') !== `Bearer ${config().CRON_SECRET}`) return new Response('Unauthorized', { status: 401 });
  const { job } = await params;
  try {
    const res = await run(job, req);
    if (res.ok) await timerRan(job);
    return res;
  } catch (e) {
    await timerRan(job); // It was tapped: the timer is alive even though the job failed.
    await recordError(e, `/api/cron/${job}`);
    // Where it broke, but not the message: a database error's message holds the row it was saving.
    const where = e instanceof Error ? (e.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 8).join('\n') : '';
    console.error(`Timer ${job} failed: ${e instanceof BackupError ? e.message : `see /api/health/detail\n${where}`}`);
    return new Response('Failed', { status: 500 });
  }
}

export { handle as GET, handle as POST };
