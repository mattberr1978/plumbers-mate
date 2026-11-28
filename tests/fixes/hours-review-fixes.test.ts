import { describe, it, expect, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { engineers, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { promise } from '@/domain/availability';
import { DEFAULT_SETTINGS } from '@/domain/types';
import { runDigest } from '@/server/digest';
import { setOverride } from '@/server/settings';
import { insertEngineer } from '../helpers';

describe('review fix: busy never promises today', () => {
  const busy = { ...DEFAULT_SETTINGS, override: { mode: 'busy' as const, until: '2026-12-03T00:00:00.000Z' } };
  it('promises the next day with hours while busy', () => {
    expect(promise(new Date('2026-12-02T16:00:00Z'), busy)).toBe('tomorrow after 3pm');
    expect(promise(new Date('2026-12-02T14:30:00Z'), busy)).toBe('tomorrow after 3pm');
  });
  it('free override does not change the promise', () => {
    expect(promise(new Date('2026-12-02T14:30:00Z'), { ...busy, override: { mode: 'free', until: busy.override.until } })).toBe('after 3pm today');
  });
});

describe('review fix: the 3pm summary never undoes a settings change', () => {
  let db: Db; let p: Providers; let eng: Engineer;
  beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db); });
  it('keeps an override Gary set while the summary was being sent', async () => {
    const clock = fixedClock('2026-12-02T15:00:00Z');
    const { simulateSms } = await import('@/server/sim');
    await simulateSms(db, p, { From: '+447700900555', To: eng.businessNumber, Body: 'SE9 4AB help' }, '2026-12-02T10:00:00Z');
    const slowMessenger = { send: async (m: { from: string; to: string; body: string }) => {
      await setOverride(db, eng.id, 'busy', clock); // Gary taps "I'm busy" mid-send
      return p.messenger.send(m);
    } };
    expect(await runDigest(db, { ...p, messenger: slowMessenger }, clock)).toBe(1);
    const [row] = await db.select().from(engineers).where(eq(engineers.id, eng.id));
    expect(row.settings.override?.mode).toBe('busy');
    expect(row.settings.lastDigestAt).toBe('2026-12-02T15:00:00.000Z');
  });
});
