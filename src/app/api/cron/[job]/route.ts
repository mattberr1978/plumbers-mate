import { config } from '@/config';
import { requestContext } from '@/server/http';
import { runReviewRequests } from '@/server/reviews';
import { runInvoiceReminders } from '@/server/invoices';
import { runCertReminders } from '@/server/reminders';
import { runBookingReminders } from '@/server/booking-reminders';
import { runWeeklyReport } from '@/server/weekly-report';
import { runDigest, runRetention } from '@/server/digest';

export const dynamic = 'force-dynamic';

async function handle(req: Request, { params }: { params: Promise<{ job: string }> }) {
  if (req.headers.get('authorization') !== `Bearer ${config().CRON_SECRET}`) return new Response('Unauthorized', { status: 401 });
  const { job } = await params;
  const { db, p, clock } = await requestContext(req);
  if (job === 'digest') return new Response(`Digest: ${await runDigest(db, p, clock)} sent`);
  if (job === 'retention') return new Response(`Retention: ${await runRetention(db, p, clock)} files deleted`);
  if (job === 'reviews') return new Response(`Reviews: ${await runReviewRequests(db, p, clock)} sent`);
  if (job === 'invoice-reminders') return new Response(`Invoice reminders: ${await runInvoiceReminders(db, p, clock)} sent`);
  if (job === 'cert-reminders') return new Response(`Certificate reminders: ${await runCertReminders(db, p, clock)} sent`);
  if (job === 'booking-reminders') return new Response(`Booking reminders: ${await runBookingReminders(db, p, clock)} sent`);
  if (job === 'weekly-report') return new Response(`Weekly report: ${await runWeeklyReport(db, p, clock)} sent`);
  return new Response('Not found', { status: 404 });
}

export { handle as GET, handle as POST };
