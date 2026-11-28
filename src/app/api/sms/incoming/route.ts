import { handleInboundSms } from '@/server/sms';
import { readForm, requestContext, xml } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const { db, p, clock } = await requestContext(req);
  return xml(await handleInboundSms(db, p, await readForm(req), clock));
}
