import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, messages, type Engineer } from '@/db/schema';
import { createTwilioProviders, setProvidersForTest, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { twilioSignature } from '@/lib/twilio-signature';
import { requestLoginCode, verifyLoginCode } from '@/server/auth';
import { handleInboundSms } from '@/server/sms';
import * as voice from '@/server/voice';
import { insertEngineer } from '../helpers';
import { MATT, RE1, fakeHttp, liveEnv } from '../live-phones';

const WED_10 = fixedClock('2026-12-02T10:00:00Z');
const WED_16 = fixedClock('2026-12-02T16:00:00Z'); // his answering hours
const BIZ = '+447700900100'; const GARY = '+447700900200'; const LINDA = '+447700900123';
let db: Db; let eng: Engineer; let p: Providers; let http: ReturnType<typeof fakeHttp>; let dir: string;
const setUp = async (divertCalls: boolean) => {
  eng = await insertEngineer(db, { businessNumber: BIZ, mobileNumber: GARY, settings: { divertCalls } });
};
beforeEach(async () => {
  liveEnv();
  dir = mkdtempSync(path.join(tmpdir(), 'pm-live-'));
  vi.stubEnv('DATA_DIR', dir);
  db = await createTestDb();
  http = fakeHttp();
  p = createTwilioProviders(db, { fetch: http.fetch, now: () => WED_10.now() });
  p.telephony.recordingGraceMs = 30;
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); setProvidersForTest(null); rmSync(dir, { recursive: true, force: true }); });

const form = (o: Record<string, string>) => new URLSearchParams({ From: LINDA, To: BIZ, ...o });
const rows = () => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
const ring = (sid: string, more = {}, clock = WED_16) => voice.handleIncoming(db, p, form({ CallSid: sid, ...more }), clock);
const hangUp = (sid: string, more = {}) => voice.handleStatus(db, p, form({ CallSid: sid, CallStatus: 'completed', ...more }), WED_10);
const press1 = (sid: string) => voice.handleMenu(db, p, form({ CallSid: sid, Digits: '1' }), WED_10, {});
const leave = (sid: string, more = {}) => voice.handleRecording(db, p, form({ CallSid: sid, RecordingSid: RE1, RecordingUrl: 'https://evil.example/x', RecordingDuration: '12', ...more }), WED_10, { job: 'no_heat' });
const words = (sid: string, text: string) => voice.handleTranscription(db, p, form({ CallSid: sid, RecordingSid: RE1, TranscriptionStatus: 'completed', TranscriptionText: text }), WED_10);

describe('divert mode', () => {
  it('on: goes straight to the greeting, even in his hours; the text still says when he’ll call', async () => {
    await setUp(true);
    const xml = await ring('CA1');
    expect(xml).not.toContain('<Dial');
    expect(xml).toContain('If you smell gas, hang up and call 0800 111 999 now.');
    await hangUp('CA1');
    expect(http.texts(LINDA)[0].params.Body).toMatch(/^Sorry we missed you.*after 3pm today/);
  });

  it('off: rings him, unless the network says the call came from his mobile', async () => {
    await setUp(false);
    expect(await ring('CA1')).toContain('<Dial');
    await hangUp('CA1');
    expect(await ring('CA2', { ForwardedFrom: GARY })).not.toContain('<Dial');
  });

  it('off, but his phone diverts our own ring straight back: sounds busy, and only one missed call', async () => {
    await setUp(false);
    expect(await ring('CA1')).toContain('<Dial');
    expect(await ring('CA2')).toContain('<Reject reason="busy"/>');
    await hangUp('CA2', { CallStatus: 'busy' });
    expect(await rows()).toHaveLength(0);
    await voice.handleAfterDial(db, p, form({ CallSid: 'CA1', DialCallStatus: 'busy' }), WED_16);
    await hangUp('CA1');
    expect(await rows()).toHaveLength(1);
    expect(http.texts(LINDA)).toHaveLength(1);
    expect(await ring('CA3')).toContain('<Dial'); // rings again next time
  });

  it('a different caller while he’s being rung gets the greeting, not a busy tone', async () => {
    await setUp(false);
    await ring('CA1');
    const xml = await ring('CA2', { From: '+447700900124' });
    expect(xml).toContain('<Gather');
    expect(xml).not.toContain('<Dial');
  });

  it('our call-back ring diverted back here is turned away', async () => {
    await setUp(true);
    expect(await ring('CA1', { From: BIZ })).toContain('<Reject');
    await hangUp('CA1', { From: BIZ, CallStatus: 'no-answer' });
    expect(await rows()).toHaveLength(0);
  });

  it('a network that shows his mobile instead of the caller’s counts as withheld: no text to him', async () => {
    await setUp(true);
    await ring('CA1', { From: GARY }); await hangUp('CA1', { From: GARY });
    expect((await rows())[0]).toMatchObject({ customerPhone: null, phoneKind: 'withheld' });
    expect(http.texts()).toHaveLength(0);
  });
});

describe('missed-call text back', () => {
  beforeEach(() => setUp(true));

  it.each(['completed', 'no-answer', 'busy', 'canceled'])('a call that ends "%s" gets one text, however often Twilio repeats itself', async (CallStatus) => {
    await ring('CA1');
    await Promise.all([hangUp('CA1', { CallStatus }), hangUp('CA1', { CallStatus }), hangUp('CA1', { CallStatus })]);
    expect(http.texts(LINDA)).toHaveLength(1);
  });

  it('chose an option then hung up before the beep: still a missed call, still a text', async () => {
    await ring('CA1'); await press1('CA1'); await hangUp('CA1');
    expect((await rows())[0]).toMatchObject({ source: 'missed_call' });
    expect(http.texts(LINDA)[0].params.Body).toMatch(/^Sorry we missed you/);
  });

  it('hung up on the beep (a one-second recording) counts as a hang-up', async () => {
    await ring('CA1'); await press1('CA1');
    await leave('CA1', { RecordingDuration: '1' }); await hangUp('CA1');
    expect(await rows()).toHaveLength(1);
    expect(http.texts(LINDA).map((t) => t.params.Body.slice(0, 5))).toEqual(['Sorry']);
  });

  it('hanging up after a message: the message wins, even when both arrive together', async () => {
    await ring('CA1'); await press1('CA1');
    await Promise.all([hangUp('CA1'), leave('CA1')]);
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ source: 'call', recordingKey: `recordings/${RE1}.mp3` });
    expect(http.texts(LINDA)).toHaveLength(1);
    expect(http.texts(LINDA)[0].params.Body).toMatch(/^Thanks/);
  });

  it('one text per caller per day, even two calls at once', async () => {
    await ring('CA1'); await ring('CA2');
    await Promise.all([hangUp('CA1'), hangUp('CA2')]);
    await ring('CA3'); await hangUp('CA3');
    expect(http.texts(LINDA)).toHaveLength(1);
  });

  it.each([['landline', '+442079460123'], ['withheld', 'anonymous']])('%s: in the inbox, no text', async (_n, From) => {
    await ring('CA1', { From }); await hangUp('CA1', { From });
    expect(await rows()).toHaveLength(1);
    expect(http.texts()).toHaveLength(0);
  });

  it('STOP is respected; START lets texts through again', async () => {
    await handleInboundSms(db, p, form({ MessageSid: 'SM1', Body: 'STOP' }), WED_10);
    await ring('CA1'); await hangUp('CA1');
    expect(http.texts()).toHaveLength(0);
    await handleInboundSms(db, p, form({ MessageSid: 'SM2', Body: 'Start' }), WED_10);
    await ring('CA2'); await hangUp('CA2');
    expect(http.texts(LINDA)).toHaveLength(1);
  });
});

describe('voicemail words arrive later', () => {
  beforeEach(() => setUp(true));

  it('asks Twilio to write it down, under its two-minute limit', async () => {
    const xml = await press1('CA1');
    expect(xml).toContain('maxLength="115"');
    expect(xml).toContain('transcribeCallback="/api/voice/transcription"');
    expect(xml).toContain('recordingStatusCallback="/api/voice/recording-ready"');
  });

  it('texts the caller straight away, then fills in the words once, with no second text', async () => {
    await ring('CA1'); await press1('CA1'); await leave('CA1');
    expect(http.texts(LINDA)).toHaveLength(1);
    expect(http.calls.some((c) => c.url.includes('evil'))).toBe(false);
    await words('CA1', 'Mrs Patel SE9 4AB no heating'); await words('CA1', 'Mrs Patel SE9 4AB no heating');
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ transcript: 'Mrs Patel SE9 4AB no heating', postcode: 'SE9 4AB', areaName: 'Lewisham' });
    expect(http.texts(LINDA)).toHaveLength(1);
  });

  it('a gas smell in the words alerts the engineer once', async () => {
    await ring('CA1'); await press1('CA1'); await leave('CA1');
    await words('CA1', 'I can smell gas in the kitchen SE9 4AB'); await words('CA1', 'I can smell gas in the kitchen SE9 4AB');
    expect(http.texts(GARY)).toHaveLength(1);
    expect(http.texts(GARY)[0].params.Body).toMatch(/^GAS SMELL/);
  });

  it('keeps our own copy when the recording is ready', async () => {
    await voice.handleRecordingReady(db, p, form({ RecordingSid: RE1 }), WED_10);
    expect(http.calls.filter((c) => c.url.includes('/Recordings/'))).toHaveLength(1);
    expect(await p.files.get(`recordings/${RE1}.mp3`)).not.toBeNull();
  });
});

describe('call back', () => {
  it('his voicemail can’t be put through: a key press comes first', async () => {
    await setUp(true);
    const xml = await voice.handleBridgeScreen(db, p, form({}), WED_10, { enquiry: 'e', engineer: 'g' });
    expect(xml).toContain('/api/voice/bridge-answer?enquiry=e&amp;engineer=g');
    expect(xml).toContain('<Hangup/>');
    expect(xml).not.toContain('<Dial');
  });
});

describe('log in', () => {
  it('texts a code that works, and keeps the code out of the history', async () => {
    await setUp(true);
    await requestLoginCode(db, p, '07700 900200', WED_10);
    const code = http.texts(GARY)[0].params.Body.match(/\b(\d{6})\b/)![1];
    const kept = await withTenant(db, eng.id, (tx) => tx.select().from(messages));
    expect(kept.map((m) => m.body)).toEqual(['Log-in code']);
    expect(await verifyLoginCode(db, GARY, code, WED_10)).toBeTruthy();
    expect(http.texts(MATT)).toHaveLength(0);
  });
});

describe('nothing private in the logs', () => {
  it('no numbers, words, codes or credentials, whatever goes wrong', async () => {
    const said: string[] = [];
    for (const k of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, k).mockImplementation((...a) => { said.push(a.map((x) => (x instanceof Error ? x.stack : JSON.stringify(x))).join(' ')); });
    await setUp(true);
    http = fakeHttp((c) => (c.url.includes('postcodes') ? undefined : Response.json({ code: 21211, message: `${c.params.To} ${c.params.Body}` }, { status: 400 })));
    p = createTwilioProviders(db, { fetch: http.fetch, now: () => WED_10.now() });
    p.telephony.recordingGraceMs = 1;
    await ring('CA1'); await press1('CA1'); await leave('CA1'); await words('CA1', 'Mrs Patel smells gas SE9 4AB');
    await voice.handleStatus(db, p, form({ CallSid: 'CA9', CallStatus: 'completed' }), WED_10);
    await requestLoginCode(db, p, GARY, WED_10);
    const all = said.join('\n');
    expect(said.length).toBeGreaterThan(0);
    expect(all).not.toMatch(/7700|900123|Patel|test-token|inbox code|Sorry we/);
  });
});

describe('webhook routes', () => {
  const post = async (step: string, o: Record<string, string>, signed: boolean) => {
    const { POST } = await import('@/app/api/voice/[step]/route');
    const url = `https://live.example/api/voice/${step}`;
    const body = form(o);
    return POST(new Request(url, { method: 'POST', body: body.toString(), headers: signed ? { 'x-twilio-signature': twilioSignature('test-token', url, body) } : {} }), { params: Promise.resolve({ step }) });
  };
  it.each(Object.keys(voice.VOICE_HANDLERS))('%s refuses anything not signed by Twilio', async (step) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await post(step, { CallSid: 'CA1' }, false)).status).toBe(403);
  });
  it('the greeting is in a British voice, the gas number read as digits, the words unchanged', async () => {
    const said = voice.britishVoice(voice.response(voice.say('If you smell gas, hang up and call 0800 111 999 now.')));
    expect(said).toContain('<Say voice="Polly.Amy" language="en-GB">');
    expect(said.replace(/<[^>]+>/g, '')).toBe('If you smell gas, hang up and call 0800 111 999 now.');
    expect(said).toContain('<say-as interpret-as="telephone">0800 111 999</say-as>');
  });
});
