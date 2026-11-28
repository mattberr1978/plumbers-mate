import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { fixedClock } from '@/domain/time';
import * as voice from '@/server/voice';
import { handleInboundSms } from '@/server/sms';
import { requestLoginCode, verifyLoginCode } from '@/server/auth';
import { isAdminAuthorized } from '@/lib/admin-auth';
import { config } from '@/config';
import { insertEngineer } from '../helpers';

const WED_10 = fixedClock('2026-12-02T10:00:00Z');
const BIZ = '+447700900100';
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { businessNumber: BIZ, mobileNumber: '+447700900200' });
});
const form = (o: Record<string, string>) => new URLSearchParams(o);
const rows = () => withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
const smsTo = async (to: string) => (await db.select().from(simOutbox)).filter((r) => r.kind === 'sms' && (r.payload as { to: string }).to === to).map((r) => (r.payload as { body: string }).body);

describe('review fix: admin auth', () => {
  it('accepts only the admin password', () => {
    const b = (s: string) => `Basic ${Buffer.from(s).toString('base64')}`;
    expect(isAdminAuthorized(b('matt:admin'), 'admin')).toBe(true);
    expect(isAdminAuthorized(b('matt:nope'), 'admin')).toBe(false);
    expect(isAdminAuthorized('Basic %%%notbase64', 'admin')).toBe(false);
    expect(isAdminAuthorized(null, 'admin')).toBe(false);
  });
});

describe('review fix: hang-up during voicemail', () => {
  it('status arriving before the recording does not create a missed call; the recording creates one enquiry', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CR1', From: '+447700900160', To: BIZ }), WED_10);
    await voice.handleMenu(db, p, form({ CallSid: 'CR1', Digits: '1', From: '+447700900160', To: BIZ }), WED_10, {});
    await voice.handleStatus(db, p, form({ CallSid: 'CR1', CallStatus: 'completed', From: '+447700900160', To: BIZ }), WED_10);
    expect(await rows()).toHaveLength(0);
    const url = await putFakeRecording(p.files, 'RER1', 'SE9 4AB no heating');
    await voice.handleRecording(db, p, form({ CallSid: 'CR1', RecordingSid: 'RER1', RecordingUrl: url, From: '+447700900160', To: BIZ }), WED_10, { job: 'no_heat' });
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0].source).toBe('call');
    const texts = await smsTo('+447700900160');
    expect(texts.filter((t) => t.startsWith('Sorry we missed you'))).toHaveLength(0);
    expect(texts.filter((t) => t.startsWith('Thanks'))).toHaveLength(1);
  });

  it('a record action with no recording becomes a missed call', async () => {
    await voice.handleIncoming(db, p, form({ CallSid: 'CR2', From: '+447700900161', To: BIZ }), WED_10);
    await voice.handleMenu(db, p, form({ CallSid: 'CR2', Digits: '2', From: '+447700900161', To: BIZ }), WED_10, {});
    await voice.handleRecording(db, p, form({ CallSid: 'CR2', From: '+447700900161', To: BIZ }), WED_10, { job: 'service_cert' });
    await voice.handleStatus(db, p, form({ CallSid: 'CR2', CallStatus: 'completed', From: '+447700900161', To: BIZ }), WED_10);
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ source: 'missed_call', jobType: 'service_cert' });
    expect((await smsTo('+447700900161')).filter((t) => t.startsWith('Sorry we missed you'))).toHaveLength(1);
  });
});

describe('review fix: failures do not swallow retries', () => {
  it('a recording that fails part-way can be retried', async () => {
    const url = await putFakeRecording(p.files, 'RER3', 'SE9 4AB help');
    const broken = { ...p, transcriber: { transcribe: vi.fn().mockRejectedValueOnce(new Error('stt down')) } };
    const f = form({ CallSid: 'CR3', RecordingSid: 'RER3', RecordingUrl: url, From: '+447700900162', To: BIZ });
    await expect(voice.handleRecording(db, broken, f, WED_10, {})).rejects.toThrow('stt down');
    await voice.handleRecording(db, p, f, WED_10, {});
    expect(await rows()).toHaveLength(1);
  });

  it('an SMS provider failure does not fail the webhook', async () => {
    const flaky = { ...p, messenger: { send: vi.fn().mockRejectedValue(new Error('carrier rejected')) } };
    await expect(handleInboundSms(db, flaky, form({ From: '+447700900163', To: BIZ, Body: 'SE9 4AB service please', MessageSid: 'SMx' }), WED_10)).resolves.toContain('<Response>');
    expect(await rows()).toHaveLength(1);
  });
});

describe('review fix: login brute force', () => {
  it('limits code requests to 3 per 15 minutes', async () => {
    for (let i = 0; i < 5; i++) await requestLoginCode(db, p, '+447700900200', WED_10);
    expect(await smsTo('+447700900200')).toHaveLength(3);
  });

  it('counts wrong guesses across codes, so requesting a new code does not reset them', async () => {
    let code = '';
    for (let round = 0; round < 3; round++) {
      await requestLoginCode(db, p, '+447700900200', WED_10);
      code = (await smsTo('+447700900200')).at(-1)!.match(/(\d{6})/)![1];
      const wrong = code === '123456' ? '654321' : '123456';
      for (let i = 0; i < 2; i++) await verifyLoginCode(db, '+447700900200', wrong, WED_10);
    }
    expect(await verifyLoginCode(db, '+447700900200', code, WED_10)).toBeNull();
  });
});

describe('review fix: production secrets', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });
  it('refuses default secrets in production', () => {
    process.env = { ...saved, NODE_ENV: 'production' };
    delete process.env.SESSION_SECRET; delete process.env.CRON_SECRET; delete process.env.ADMIN_PASSWORD;
    expect(() => config()).toThrow(/SESSION_SECRET/);
  });
  it('accepts real secrets in production', () => {
    process.env = { ...saved, NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(40), CRON_SECRET: 'y'.repeat(30), ADMIN_PASSWORD: 'a-long-admin-password' };
    expect(config().SESSION_SECRET).toBe('x'.repeat(40));
  });
});
