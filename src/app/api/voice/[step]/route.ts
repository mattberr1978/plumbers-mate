import { safeError } from '@/lib/safe-error';
import { VOICE_HANDLERS, britishVoice } from '@/server/voice';
import { queryOf, readTwilioForm, requestContext, xml } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  const handler = VOICE_HANDLERS[step];
  if (!handler) return new Response('Not found', { status: 404 });
  const read = await readTwilioForm(req);
  if ('reject' in read) return read.reject;
  try {
    const { db, p, clock } = await requestContext(req);
    const twiml = await handler(db, p, read.form, clock, queryOf(req));
    return xml(p.telephony.real ? britishVoice(twiml) : twiml);
  } catch (e) {
    // The error itself can hold a phone number or what the caller said, so it isn't logged. 500 lets Twilio try again.
    console.error(`Phone webhook ${step} failed:`, safeError(e));
    return new Response('Something went wrong', { status: 500 });
  }
}
