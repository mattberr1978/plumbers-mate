import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { getViewerDocument } from '@/server/job-viewers';

export const dynamic = 'force-dynamic';

/** L4: the PDF of a document that is on this viewer's own page – nothing else. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; docId: string }> }) {
  const { token, docId } = await params;
  const doc = await getViewerDocument(await getDb(), token, docId, systemClock);
  if (!doc) return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(doc.pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${doc.number}.pdf"`, 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
}
