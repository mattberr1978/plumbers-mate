import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Twilio signs every webhook: base64(HMAC-SHA1(authToken, fullUrl + each POST param name+value, sorted by name)).
 * https://www.twilio.com/docs/usage/security#validating-requests
 */
export function twilioSignature(authToken: string, url: string, params: URLSearchParams): string {
  const pairs = [...params.entries()].sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0));
  const data = url + pairs.map(([k, v]) => k + v).join('');
  return createHmac('sha1', authToken).update(data, 'utf8').digest('base64');
}

/** Constant-time check of the X-Twilio-Signature header against any of the URLs the request could have been sent to. */
export function validTwilioSignature(authToken: string, header: string | null, urls: string[], params: URLSearchParams): boolean {
  if (!authToken || !header) return false;
  const got = Buffer.from(header);
  return urls.some((url) => {
    const want = Buffer.from(twilioSignature(authToken, url, params));
    return want.length === got.length && timingSafeEqual(want, got);
  });
}

/**
 * The public URL Twilio called. Behind Render's proxy the app sees an internal address, so rebuild it from
 * APP_URL, and from X-Forwarded-Proto/Host as a second candidate. Path and query come from the request.
 */
export function publicUrls(req: Request, appUrl: string): string[] {
  const u = new URL(req.url);
  const tail = u.pathname + u.search;
  const out = new Set<string>();
  try { out.add(new URL(appUrl).origin + tail); } catch { /* bad APP_URL – fall through to headers */ }
  const host = req.headers.get('x-forwarded-host')?.split(',')[0].trim();
  if (host) {
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim() || 'https';
    out.add(`${proto}://${host}${tail}`);
  }
  return [...out];
}
