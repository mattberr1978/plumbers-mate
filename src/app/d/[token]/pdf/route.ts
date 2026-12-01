import { getDb } from '@/db/client';
import { getPublicDocument } from '@/server/documents';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const doc = await getPublicDocument(await getDb(), (await params).token);
  if (!doc) return new Response('Not found', { status: 404 });
  return new Response(Buffer.from(doc.pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${doc.number}.pdf"`, 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } });
}
