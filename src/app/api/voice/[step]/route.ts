import { VOICE_HANDLERS } from '@/server/voice';
import { queryOf, readTwilioForm, requestContext, xml } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  const handler = VOICE_HANDLERS[step];
  if (!handler) return new Response('Not found', { status: 404 });
  const read = await readTwilioForm(req);
  if ('reject' in read) return read.reject;
  const { db, p, clock } = await requestContext(req);
  return xml(await handler(db, p, read.form, clock, queryOf(req)));
}
