import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { simulateVoice, simulateSms } from '@/server/sim';
import { config } from '@/config';
import { insertEngineer } from '../helpers';

const BIZ = '+447700900100';
const WED_10 = '2026-12-02T10:00:00.000Z';
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db, { businessNumber: BIZ }); });

describe('simulator runs calls and texts in-process (no web address needed)', () => {
  it('a simulated call returns the menu TwiML', async () => {
    const xml = await simulateVoice(db, p, '/api/voice/incoming', { CallSid: 'CAs1', From: '+447700900555', To: BIZ }, WED_10);
    expect(xml).toContain('Press 1 for no heating');
  });

  it('passes the query string through (menu attempt / job type)', async () => {
    const xml = await simulateVoice(db, p, '/api/voice/menu?attempt=1', { CallSid: 'CAs2', Digits: '3', From: '+447700900555', To: BIZ }, WED_10);
    expect(xml).toContain('job=install');
  });

  it('rejects paths that are not voice webhooks', async () => {
    await expect(simulateVoice(db, p, '/api/cron/digest', {}, WED_10)).rejects.toThrow(/not a voice step/i);
  });

  it('a simulated text creates an enquiry and an acknowledgement', async () => {
    await simulateSms(db, p, { From: '+447700900555', To: BIZ, Body: 'Service please SE13 5AB' }, WED_10);
    const rows = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: 'sms', postcode: 'SE13 5AB' });
    expect((await db.select().from(simOutbox)).length).toBeGreaterThan(0);
  });
});

describe('APP_URL', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });
  it('falls back to the address Render gives the service', () => {
    delete process.env.APP_URL;
    process.env.RENDER_EXTERNAL_URL = 'https://plumbers-mate.onrender.com';
    expect(config().APP_URL).toBe('https://plumbers-mate.onrender.com');
  });
});
