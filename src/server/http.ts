import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { config } from '@/config';
import { publicUrls, validTwilioSignature } from '@/lib/twilio-signature';
import { fixedClock, systemClock, type Clock } from '@/domain/time';

/** In demo mode the simulator can pretend it's a different time via the x-sim-now header. */
export function requestClock(req: Request): Clock {
  const simNow = req.headers.get('x-sim-now');
  if (simNow && config().PROVIDERS === 'fake' && !Number.isNaN(Date.parse(simNow))) return fixedClock(simNow);
  return systemClock;
}

export async function requestContext(req: Request) {
  const db = await getDb();
  return { db, p: getProviders(db), clock: requestClock(req) };
}

export async function readForm(req: Request): Promise<URLSearchParams> {
  const text = await req.text();
  return new URLSearchParams(text);
}

/**
 * Reads a phone webhook's form and checks it really came from Twilio. Returns a 403 response if not.
 * Demo mode (PROVIDERS=fake) and the simulator skip the check – there's no Twilio there.
 */
export async function readTwilioForm(req: Request): Promise<{ form: URLSearchParams } | { reject: Response }> {
  const form = await readForm(req);
  const c = config();
  if (c.PROVIDERS === 'fake') return { form };
  const ok = validTwilioSignature(c.TWILIO_AUTH_TOKEN ?? '', req.headers.get('x-twilio-signature'), publicUrls(req, c.APP_URL), form);
  if (!ok) {
    console.warn(`Rejected webhook with a bad or missing Twilio signature: ${new URL(req.url).pathname}`);
    return { reject: new Response('Forbidden', { status: 403 }) };
  }
  return { form };
}

export function queryOf(req: Request): Record<string, string> {
  return Object.fromEntries(new URL(req.url).searchParams.entries());
}

export function xml(body: string) {
  return new Response(body, { headers: { 'content-type': 'text/xml; charset=utf-8' } });
}
