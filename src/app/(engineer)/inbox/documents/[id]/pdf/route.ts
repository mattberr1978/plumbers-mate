import { getDb } from '@/db/client';
import { documentPdf, getDocument } from '@/server/documents';
import { isFeatureOn } from '@/server/features';
import { getSessionEngineer } from '@/server/session';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const eng = await getSessionEngineer();
  if (!eng || !isFeatureOn(eng, 'paperwork')) return new Response('Not found', { status: 404 });
  const db = await getDb();
  const d = await getDocument(db, eng.id, (await params).id);
  const pdf = d && (await documentPdf(db, eng.id, d));
  if (!d || !pdf) return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${d.number}.pdf"`, 'cache-control': 'private, no-store' } });
}
