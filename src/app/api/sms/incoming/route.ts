import { safeError } from '@/lib/safe-error';
import { handleInboundSms } from '@/server/sms';
import { readTwilioForm, requestContext, xml } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const read = await readTwilioForm(req);
  if ('reject' in read) return read.reject;
  try {
    const { db, p, clock } = await requestContext(req);
    return xml(await handleInboundSms(db, p, read.form, clock));
  } catch (e) {
    // The error itself can hold the message or a phone number, so it isn't logged. 500 lets Twilio try again.
    console.error('Text webhook failed:', safeError(e));
    return new Response('Something went wrong', { status: 500 });
  }
}
