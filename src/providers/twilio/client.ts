/**
 * The only place the app talks to Twilio: plain fetch, HTTP Basic auth, one fixed host, a time limit on every call.
 * Docs checked Dec 2026: https://www.twilio.com/docs/messaging/api/message-resource, /docs/voice/api/call-resource,
 * /docs/voice/api/recording, /docs/api/errors/20429.
 */
const API = 'https://api.twilio.com/2010-04-01/Accounts';
const LIMIT_MS = 8000;
/** 429 means "not processed" (Twilio's docs), so it is the one answer that is safe to try again. */
const BUSY_WAITS_MS = [300, 900];
/** Failures before anything reached Twilio: definitely not sent. */
const NEVER_LEFT = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT']);

/** Never carries Twilio's own words: they can include the phone number. */
export class TwilioError extends Error {
  constructor(message: string, readonly maybeDone: boolean, readonly status?: number, readonly code?: number) {
    super(message);
    this.name = 'TwilioError';
  }
}

export interface TwilioClientOptions { accountSid: string; authToken: string; fetch?: typeof fetch; limitMs?: number; wait?: (ms: number) => Promise<void> }

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function twilioClient(o: TwilioClientOptions) {
  const f = o.fetch ?? fetch;
  const wait = o.wait ?? sleep;
  const authorization = `Basic ${Buffer.from(`${o.accountSid}:${o.authToken}`).toString('base64')}`;

  /** `path` is always built by our own code, never taken from a request, so this can only ever reach our own account. */
  async function call(method: string, path: string, params?: Record<string, string>): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await f(`${API}/${o.accountSid}/${path}`, {
          method,
          headers: { authorization, ...(params ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
          body: params ? new URLSearchParams(params).toString() : undefined,
          redirect: 'error', // our credentials never follow a redirect anywhere else
          signal: AbortSignal.timeout(o.limitMs ?? LIMIT_MS),
        });
      } catch (e) {
        const code = (e as { cause?: { code?: string } }).cause?.code ?? '';
        throw new TwilioError(NEVER_LEFT.has(code) ? 'Couldn’t reach Twilio' : 'No answer from Twilio', !NEVER_LEFT.has(code));
      }
      if (res.ok) return res;
      if (res.status === 429 && attempt < BUSY_WAITS_MS.length) { await wait(BUSY_WAITS_MS[attempt]); continue; }
      const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
      const code = typeof body?.code === 'number' ? body.code : undefined;
      throw new TwilioError(`Twilio said no (${res.status}${code ? `, error ${code}` : ''})`, res.status >= 500, res.status, code);
    }
  }

  return {
    /** Creates a text or a call. Returns its id, or null if Twilio accepted it but the answer couldn't be read. */
    async create(kind: 'Messages' | 'Calls', params: Record<string, string>): Promise<string | null> {
      const res = await call('POST', `${kind}.json`, params);
      const body = (await res.json().catch(() => null)) as { sid?: unknown } | null;
      return typeof body?.sid === 'string' ? body.sid : null;
    },
    async recording(sid: string): Promise<Uint8Array> {
      const res = await call('GET', `Recordings/${sid}.mp3`);
      return new Uint8Array(await res.arrayBuffer());
    },
    async deleteRecording(sid: string): Promise<void> {
      await call('DELETE', `Recordings/${sid}.json`);
    },
  };
}
export type TwilioClient = ReturnType<typeof twilioClient>;
