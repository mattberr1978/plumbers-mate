import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createTestDb, type Db } from '@/db/client';
import { optOuts, smsLog, type Engineer } from '@/db/schema';
import { config } from '@/config';
import { createTwilioProviders, resolveProviders, type Providers } from '@/providers';
import { isFeatureOn } from '@/server/features';
import { safeToRing } from '@/providers/twilio/messenger';
import { DAILY_GAS_ALERTS, DAILY_LOGIN_CODES, DAILY_TEXTS, DAILY_TEXTS_PER_CALLER } from '@/providers/twilio/guard';
import { insertEngineer } from '../helpers';
import { AC, MATT, PLATFORM, RE1, fakeHttp, liveEnv, netError } from '../live-phones';

const BIZ = '+447700900100';
const GARY = '+447700900200';
const LINDA = '+447700900123';
let db: Db; let eng: Engineer; let dir: string; let now: Date;
beforeEach(async () => {
  liveEnv();
  dir = mkdtempSync(path.join(tmpdir(), 'pm-tw-'));
  vi.stubEnv('DATA_DIR', dir);
  now = new Date('2026-12-02T10:00:00Z');
  db = await createTestDb();
  eng = await insertEngineer(db, { businessNumber: BIZ, mobileNumber: GARY });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); rmSync(dir, { recursive: true, force: true }); });
const live = (http: ReturnType<typeof fakeHttp>): Providers => createTwilioProviders(db, { fetch: http.fetch, now: () => now });
const customer = (i: number) => `+4477009${String(10000 + i)}`;

describe('starting the live copy', () => {
  it.each(['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_NUMBER', 'OWNER_ALERT_NUMBER'])('says plainly that %s is missing', (name) => {
    vi.stubEnv(name, '');
    expect(() => resolveProviders(db, 'twilio')).toThrow(name);
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SESSION_SECRET', 'a-real-session-secret-of-some-length'); vi.stubEnv('ADMIN_PASSWORD', 'real'); vi.stubEnv('CRON_SECRET', 'real-cron');
    expect(() => config()).toThrow(name);
  });
  it('never puts the value in the message', () => {
    vi.stubEnv('TWILIO_NUMBER', '07700 900800');
    expect(() => resolveProviders(db, 'twilio')).toThrow(/^(?!.*900800).*TWILIO_NUMBER/);
  });
});

describe('texts', () => {
  it('go from the business number, with the account login, through the Messages API', async () => {
    const http = fakeHttp();
    const r = await live(http).messenger.send({ from: BIZ, to: LINDA, body: 'Hello' });
    expect(r.sid).toMatch(/^SM/);
    expect(http.calls).toEqual([{ url: `https://api.twilio.com/2010-04-01/Accounts/${AC}/Messages.json`, method: 'POST', params: { From: BIZ, To: LINDA, Body: 'Hello', SmartEncoded: 'true' }, auth: `Basic ${Buffer.from(`${AC}:test-token`).toString('base64')}` }]);
  });

  it.each(['+441134960000', '+33612345678', '+447012345678'])('never go to %s (not a UK mobile)', async (to) => {
    const http = fakeHttp();
    await expect(live(http).messenger.send({ from: BIZ, to, body: 'x' })).rejects.toThrow('UK mobile');
    expect(http.calls).toHaveLength(0);
  });

  it('never go to someone who said STOP, whichever screen sent it', async () => {
    await db.insert(optOuts).values({ engineerId: eng.id, phone: LINDA });
    const http = fakeHttp();
    await expect(live(http).messenger.send({ from: BIZ, to: LINDA, body: 'x' })).rejects.toThrow('asked not to get texts');
    expect(http.calls).toHaveLength(0);
  });

  it('are never sent twice when Twilio may have taken it (time out, dropped line, 500)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const bad of [() => new DOMException('t', 'TimeoutError') as unknown as Error, () => netError('ECONNRESET'), () => new Response('oops', { status: 500 }), () => new Response('not json', { status: 201 })]) {
      const http = fakeHttp(() => bad());
      expect((await live(http).messenger.send({ from: BIZ, to: customer(1), body: 'x' })).sid).toMatch(/^unconfirmed_/);
      expect(http.calls).toHaveLength(1);
      await db.delete(smsLog);
    }
  });

  it('try again only after 429, which Twilio promises was not processed', async () => {
    const http = fakeHttp((_c, n) => (n === 1 ? new Response('{}', { status: 429 }) : undefined));
    expect((await live(http).messenger.send({ from: BIZ, to: LINDA, body: 'x' })).sid).toMatch(/^SM/);
    expect(http.calls).toHaveLength(2);
  });

  it('a refused text fails without repeating Twilio’s words (they hold the number) and doesn’t use up a place', async () => {
    const http = fakeHttp(() => Response.json({ code: 21211, message: `The 'To' number ${LINDA} is not valid` }, { status: 400 }));
    const e = await live(http).messenger.send({ from: BIZ, to: LINDA, body: 'x' }).catch((x: Error) => x);
    expect((e as Error).message).toBe('Twilio said no (400, error 21211)');
    expect(await db.select().from(smsLog)).toHaveLength(0);
  });
});

describe('spend guard', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });

  it(`stops at ${DAILY_TEXTS_PER_CALLER} a day to one caller, tells Matt once, and starts again the next day`, async () => {
    const http = fakeHttp(); const { messenger } = live(http);
    const send = () => messenger.send({ from: BIZ, to: LINDA, body: 'x' });
    for (let i = 0; i < DAILY_TEXTS_PER_CALLER; i++) await send();
    await expect(send()).rejects.toThrow('Ring them instead');
    await expect(send()).rejects.toThrow('Ring them instead');
    expect(http.texts(LINDA)).toHaveLength(DAILY_TEXTS_PER_CALLER);
    expect(http.texts(MATT)).toHaveLength(1);
    expect(http.texts(MATT)[0].params.From).toBe(PLATFORM);
    expect(http.texts(MATT)[0].params.Body).not.toContain('900123');
    now = new Date('2026-12-03T10:00:00Z');
    await send();
    expect(http.texts(LINDA)).toHaveLength(DAILY_TEXTS_PER_CALLER + 1);
  });

  it(`stops at ${DAILY_TEXTS} a day per engineer; log-in codes and gas alerts still go; another engineer isn’t affected`, async () => {
    const other = await insertEngineer(db, { businessNumber: '+447700900101', mobileNumber: '+447700900201' });
    const http = fakeHttp(); const { messenger } = live(http);
    for (let i = 0; i < DAILY_TEXTS; i++) await messenger.send({ from: BIZ, to: customer(i), body: 'x' });
    await expect(messenger.send({ from: BIZ, to: customer(99), body: 'x' })).rejects.toThrow('daily limit');
    await expect(messenger.send({ from: BIZ, to: GARY, body: 'digest', kind: 'digest' })).rejects.toThrow('daily limit');
    expect(http.texts(MATT)).toHaveLength(1);
    await messenger.send({ from: BIZ, to: GARY, body: 'code', kind: 'login_code' });
    await messenger.send({ from: BIZ, to: GARY, body: 'gas', kind: 'gas_alert' });
    await messenger.send({ from: other.businessNumber, to: customer(1), body: 'x' });
  });

  it.each([['login_code', DAILY_LOGIN_CODES], ['gas_alert', DAILY_GAS_ALERTS]])('%s has its own limit of %i', async (kind, most) => {
    const http = fakeHttp(); const { messenger } = live(http);
    for (let i = 0; i < most; i++) await messenger.send({ from: BIZ, to: GARY, body: 'x', kind });
    await expect(messenger.send({ from: BIZ, to: GARY, body: 'x', kind })).rejects.toThrow('today');
    expect(http.texts(MATT)).toHaveLength(1);
  });

  it('a customer can’t be texted through the log-in lane', async () => {
    const http = fakeHttp(); const { messenger } = live(http);
    for (let i = 0; i < DAILY_TEXTS_PER_CALLER; i++) await messenger.send({ from: BIZ, to: LINDA, body: 'x', kind: 'login_code' });
    await expect(messenger.send({ from: BIZ, to: LINDA, body: 'x', kind: 'login_code' })).rejects.toThrow();
  });

  it('two at the same moment can’t both take the last place', async () => {
    const http = fakeHttp(); const { messenger } = live(http);
    const all = await Promise.allSettled(Array.from({ length: 6 }, () => messenger.send({ from: BIZ, to: LINDA, body: 'x' })));
    expect(all.filter((r) => r.status === 'fulfilled')).toHaveLength(DAILY_TEXTS_PER_CALLER);
    expect(http.texts(LINDA)).toHaveLength(DAILY_TEXTS_PER_CALLER);
  });
});

describe('call back', () => {
  const ask = { engineerMobile: GARY, customer: LINDA, callerId: BIZ, enquiryId: 'e1', engineerId: 'g1' };
  it('rings the engineer first, from the business number, and asks for a key press', async () => {
    const http = fakeHttp();
    await live(http).telephony.startBridgedCall(ask);
    expect(http.calls[0].url).toMatch(/\/Calls\.json$/);
    expect(http.calls[0].params).toMatchObject({ To: GARY, From: BIZ, Url: 'https://live.example/api/voice/bridge-screen?enquiry=e1&engineer=g1' });
  });
  it('won’t ring premium or foreign numbers', async () => {
    const http = fakeHttp();
    for (const customerNo of ['+449012345678', '+448712345678', '+447012345678', '+23212345678']) {
      await expect(live(http).telephony.startBridgedCall({ ...ask, customer: customerNo })).rejects.toThrow('your own phone');
    }
    expect(http.calls).toHaveLength(0);
    expect(safeToRing('+442079460000') && safeToRing(LINDA)).toBe(true);
  });
});

describe('voicemails', () => {
  const key = `recordings/${RE1}.mp3`;
  it('are fetched once from our own Twilio account, then served from our disk', async () => {
    const http = fakeHttp(); const { files } = live(http);
    expect(await files.get(key)).toMatchObject({ contentType: 'audio/mpeg' });
    await files.get(key);
    expect(http.calls.map((c) => c.url)).toEqual([`https://api.twilio.com/2010-04-01/Accounts/${AC}/Recordings/${RE1}.mp3`]);
  });
  it('any other key never leaves the building', async () => {
    const http = fakeHttp(); const { files } = live(http);
    for (const k of ['recordings/REnope.mp3', 'https://evil.example/x.mp3', `recordings/${RE1}.mp3/../x`, 'photos/a.jpg']) expect(await files.get(k)).toBeNull();
    expect(http.calls).toHaveLength(0);
  });
  it('one that isn’t ready yet can be fetched later', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const http = fakeHttp((_c, n) => (n === 1 ? new Response('{}', { status: 404 }) : undefined)); const { files } = live(http);
    expect(await files.get(key)).toBeNull();
    expect(await files.get(key)).not.toBeNull();
  });
  it('deleting one deletes Twilio’s copy too', async () => {
    const http = fakeHttp(); const { files } = live(http);
    await files.get(key); await files.delete(key);
    expect(http.calls.at(-1)).toMatchObject({ method: 'DELETE', url: expect.stringMatching(new RegExp(`/Recordings/${RE1}\\.json$`)) });
  });
});

describe('places', () => {
  it('real postcodes get their area; a made-up one is null; an outage keeps the postcode', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await live(fakeHttp()).postcodes.lookup('se12 8aa')).toEqual({ postcode: 'SE12 8AA', outcode: 'SE12', areaName: 'Lewisham' });
    expect(await live(fakeHttp()).postcodes.lookup('SE12')).toEqual({ postcode: 'SE12', outcode: 'SE12', areaName: 'Lewisham' });
    expect(await live(fakeHttp(() => new Response('{}', { status: 404 }))).postcodes.lookup('SE12 8AA')).toBeNull();
    expect(await live(fakeHttp(() => netError('ENOTFOUND'))).postcodes.lookup('SE12 8AA')).toMatchObject({ postcode: 'SE12 8AA', areaName: null });
  });
  it('travel is an estimate from the distance', async () => {
    expect(await live(fakeHttp()).travel.minutesFrom('SE12', 'SE9 4AB')).toBeGreaterThan(3);
  });
});

describe('what isn’t set up live says so', () => {
  it('no email, no address finder, never a pretend one', async () => {
    const p = live(fakeHttp());
    expect([p.email.available, p.addresses.available]).toEqual([false, false]);
    await expect(p.email.send({ to: 'a@b.c', subject: '', body: '' })).rejects.toThrow();
    await expect(p.addresses.find('SE12 8AA')).rejects.toThrow();
    expect(isFeatureOn({ settings: { ...eng.settings, features: { addressFinder: true } } }, 'addressFinder')).toBe(false);
  });
});
