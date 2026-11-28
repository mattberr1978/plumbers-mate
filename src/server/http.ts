import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { config } from '@/config';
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

export function queryOf(req: Request): Record<string, string> {
  return Object.fromEntries(new URL(req.url).searchParams.entries());
}

export function xml(body: string) {
  return new Response(body, { headers: { 'content-type': 'text/xml; charset=utf-8' } });
}
