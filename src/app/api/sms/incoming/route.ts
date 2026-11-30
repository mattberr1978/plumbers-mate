import { handleInboundSms } from '@/server/sms';
import { readTwilioForm, requestContext, xml } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const read = await readTwilioForm(req);
  if ('reject' in read) return read.reject;
  const { db, p, clock } = await requestContext(req);
  return xml(await handleInboundSms(db, p, read.form, clock));
}
