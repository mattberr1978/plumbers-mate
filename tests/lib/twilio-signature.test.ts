import { afterEach, describe, expect, it, vi } from 'vitest';
import { publicUrls, twilioSignature, validTwilioSignature } from '@/lib/twilio-signature';
import { readTwilioForm } from '@/server/http';

// Twilio's own published example (docs + twilio-node tests).
const TOKEN = '12345';
const URL_ = 'https://mycompany.com/myapp.php?foo=1&bar=2';
const params = () => new URLSearchParams({ CallSid: 'CA1234567890ABCDE', Caller: '+14158675309', Digits: '1234', From: '+14158675309', To: '+18005551212' });
const SIG = 'RSOYDt4T1cUTdK1PDd93/VVr8B8=';

describe('Twilio signature', () => {
  it("matches Twilio's published example", () => {
    expect(twilioSignature(TOKEN, URL_, params())).toBe(SIG);
    expect(validTwilioSignature(TOKEN, SIG, [URL_], params())).toBe(true);
  });

  it('param order in the body does not matter', () => {
    const shuffled = new URLSearchParams([...params().entries()].reverse());
    expect(validTwilioSignature(TOKEN, SIG, [URL_], shuffled)).toBe(true);
  });

  it('rejects a tampered parameter', () => {
    const p = params(); p.set('Digits', '9999');
    expect(validTwilioSignature(TOKEN, SIG, [URL_], p)).toBe(false);
  });

  it('rejects a missing header, a wrong token, a wrong URL, and a missing token', () => {
    expect(validTwilioSignature(TOKEN, null, [URL_], params())).toBe(false);
    expect(validTwilioSignature('other', SIG, [URL_], params())).toBe(false);
    expect(validTwilioSignature(TOKEN, SIG, ['https://evil.example/myapp.php?foo=1&bar=2'], params())).toBe(false);
    expect(validTwilioSignature('', SIG, [URL_], params())).toBe(false);
    expect(validTwilioSignature(TOKEN, 'short', [URL_], params())).toBe(false);
  });

  it("rebuilds the public URL behind Render's proxy", () => {
    const req = new Request('http://localhost:10000/api/voice/menu?attempt=2', { headers: { 'x-forwarded-host': 'plumbers-mate.onrender.com', 'x-forwarded-proto': 'https' } });
    expect(publicUrls(req, 'https://plumbers-mate.onrender.com')).toEqual(['https://plumbers-mate.onrender.com/api/voice/menu?attempt=2']);
    expect(publicUrls(req, 'http://localhost:3000')).toContain('https://plumbers-mate.onrender.com/api/voice/menu?attempt=2');
  });
});

describe('readTwilioForm', () => {
  afterEach(() => vi.unstubAllEnvs());
  const post = (headers: Record<string, string> = {}, body = params().toString()) =>
    new Request('http://localhost:10000/api/sms/incoming', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers } });
  const live = () => { vi.stubEnv('PROVIDERS', 'twilio'); vi.stubEnv('TWILIO_AUTH_TOKEN', TOKEN); vi.stubEnv('APP_URL', 'https://plumbers-mate.onrender.com'); };

  it('demo mode skips the check', async () => {
    vi.stubEnv('PROVIDERS', 'fake');
    const r = await readTwilioForm(post());
    expect('form' in r && r.form.get('Digits')).toBe('1234');
  });

  it('live: a missing signature gets 403', async () => {
    live();
    const r = await readTwilioForm(post());
    expect('reject' in r && r.reject.status).toBe(403);
  });

  it('live: a correctly signed request behind the proxy is accepted', async () => {
    live();
    const sig = twilioSignature(TOKEN, 'https://plumbers-mate.onrender.com/api/sms/incoming', params());
    const r = await readTwilioForm(post({ 'x-twilio-signature': sig, 'x-forwarded-host': 'plumbers-mate.onrender.com', 'x-forwarded-proto': 'https' }));
    expect('form' in r).toBe(true);
  });

  it('live: a tampered body gets 403', async () => {
    live();
    const sig = twilioSignature(TOKEN, 'https://plumbers-mate.onrender.com/api/sms/incoming', params());
    const p = params(); p.set('Body', 'injected');
    const r = await readTwilioForm(post({ 'x-twilio-signature': sig }, p.toString()));
    expect('reject' in r && r.reject.status).toBe(403);
  });

  it('live with no token set: everything is refused', async () => {
    vi.stubEnv('PROVIDERS', 'twilio'); vi.stubEnv('TWILIO_AUTH_TOKEN', ''); vi.stubEnv('APP_URL', 'https://plumbers-mate.onrender.com');
    const sig = twilioSignature('', 'https://plumbers-mate.onrender.com/api/sms/incoming', params());
    const r = await readTwilioForm(post({ 'x-twilio-signature': sig }));
    expect('reject' in r).toBe(true);
  });
});

describe('config', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('production with real phones refuses to start without TWILIO_AUTH_TOKEN', async () => {
    const { config } = await import('@/config');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SESSION_SECRET', 'a-real-session-secret-of-some-length');
    vi.stubEnv('ADMIN_PASSWORD', 'real'); vi.stubEnv('CRON_SECRET', 'real-cron');
    vi.stubEnv('PROVIDERS', 'twilio'); vi.stubEnv('TWILIO_AUTH_TOKEN', '');
    vi.stubEnv('TWILIO_ACCOUNT_SID', `AC${'a'.repeat(32)}`); vi.stubEnv('TWILIO_NUMBER', '+447700900800'); vi.stubEnv('OWNER_ALERT_NUMBER', '+447700900900'); vi.stubEnv('APP_URL', 'https://live.example');
    expect(() => config()).toThrow(/TWILIO_AUTH_TOKEN/);
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'set-in-render');
    expect(() => config()).not.toThrow();
  });
});
