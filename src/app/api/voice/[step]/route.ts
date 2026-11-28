import { VOICE_HANDLERS } from '@/server/voice';
import { queryOf, readForm, requestContext, xml } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  const handler = VOICE_HANDLERS[step];
  if (!handler) return new Response('Not found', { status: 404 });
  const { db, p, clock } = await requestContext(req);
  return xml(await handler(db, p, await readForm(req), clock, queryOf(req)));
}
