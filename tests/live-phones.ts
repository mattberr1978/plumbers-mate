import { vi } from 'vitest';

export const AC = `AC${'a'.repeat(32)}`;
export const MATT = '+447700900900';
export const PLATFORM = '+447700900800';
export const RE1 = `RE${'1'.repeat(32)}`;

export function liveEnv() {
  vi.stubEnv('PROVIDERS', 'twilio');
  vi.stubEnv('TWILIO_ACCOUNT_SID', AC);
  vi.stubEnv('TWILIO_AUTH_TOKEN', 'test-token');
  vi.stubEnv('TWILIO_NUMBER', PLATFORM);
  vi.stubEnv('OWNER_ALERT_NUMBER', MATT);
  vi.stubEnv('APP_URL', 'https://live.example');
  vi.stubEnv('ANTHROPIC_API_KEY', '');
}

export interface Call { url: string; method: string; params: Record<string, string>; auth: string | null }
type Answer = Response | Error | undefined;

/** Stands in for the internet: nothing in the tests ever reaches Twilio or postcodes.io. `answer` can override a reply. */
export function fakeHttp(answer: (c: Call, n: number) => Answer = () => undefined) {
  const calls: Call[] = [];
  let n = 0;
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const c: Call = { url, method: init.method ?? 'GET', params: Object.fromEntries(new URLSearchParams(String(init.body ?? ''))), auth: new Headers(init.headers).get('authorization') };
    calls.push(c);
    n++;
    const a = answer(c, n);
    if (a instanceof Error) throw a;
    if (a) return a;
    if (url.endsWith('/Messages.json')) return Response.json({ sid: `SM${String(n).padStart(32, '0')}` }, { status: 201 });
    if (url.endsWith('/Calls.json')) return Response.json({ sid: `CA${String(n).padStart(32, '0')}` }, { status: 201 });
    if (url.includes('/Recordings/')) return c.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(new Uint8Array([1, 2, 3]));
    if (url.includes('postcodes.io/postcodes/')) return Response.json({ result: { admin_district: 'Lewisham' } });
    if (url.includes('postcodes.io/outcodes/')) return Response.json({ result: { admin_district: ['Lewisham', 'Greenwich'], latitude: 51.45, longitude: url.includes('SE9') ? 0.05 : 0.01 } });
    throw new Error(`Unexpected request to ${url}`);
  }) as typeof globalThis.fetch;
  return { fetch, calls, texts: (to?: string) => calls.filter((c) => c.url.endsWith('/Messages.json') && (!to || c.params.To === to)) };
}

/** What Node's fetch throws when the line drops: never got there, or no idea. */
export const netError = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: { code } });
