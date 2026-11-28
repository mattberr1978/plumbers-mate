import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { requestLoginCode, verifyLoginCode, verifySessionToken } from '@/server/auth';
import { insertEngineer } from '../helpers';

const T0 = fixedClock('2026-12-02T16:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { mobileNumber: '+447700900200' });
});

async function latestCode(): Promise<string> {
  const rows = await db.select().from(simOutbox);
  const body = (rows.at(-1)!.payload as { body: string }).body;
  return body.match(/\b(\d{6})\b/)![1];
}

describe('engineer login', () => {
  it('sends a code to the engineer mobile and swaps it for a session once', async () => {
    await requestLoginCode(db, p, '07700 900200', T0);
    const code = await latestCode();
    expect(await verifyLoginCode(db, '07700900200', '000000' === code ? '111111' : '000000', T0)).toBeNull();
    const token = await verifyLoginCode(db, '07700900200', code, T0);
    expect(token).toBeTruthy();
    expect(await verifySessionToken(token!)).toBe(eng.id);
    expect(await verifyLoginCode(db, '07700900200', code, T0)).toBeNull();
  });

  it('codes expire after 10 minutes', async () => {
    await requestLoginCode(db, p, '+447700900200', T0);
    const code = await latestCode();
    expect(await verifyLoginCode(db, '+447700900200', code, fixedClock('2026-12-02T16:11:00Z'))).toBeNull();
  });

  it('five wrong guesses burn the code', async () => {
    await requestLoginCode(db, p, '+447700900200', T0);
    const code = await latestCode();
    const wrong = code === '123456' ? '654321' : '123456';
    for (let i = 0; i < 5; i++) await verifyLoginCode(db, '+447700900200', wrong, T0);
    expect(await verifyLoginCode(db, '+447700900200', code, T0)).toBeNull();
  });

  it('unknown numbers get nothing', async () => {
    await requestLoginCode(db, p, '07700900999', T0);
    expect(await db.select().from(simOutbox)).toHaveLength(0);
  });

  it('rejects tampered session tokens', async () => {
    expect(await verifySessionToken('nonsense')).toBeNull();
  });
});
