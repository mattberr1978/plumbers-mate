import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { eq, sql } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { engineers, enquiries, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import * as voice from '@/server/voice';
import { snoozeEnquiry } from '@/server/inbox';
import { insertEngineer } from '../helpers';

const BIZ = '+447700900100';
const END_WED = '2026-12-03T00:00:00.000Z';
let db: Db; let p: Providers;
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); });
const incoming = (clock: string) => voice.handleIncoming(db, p, new URLSearchParams({ CallSid: `CA${Math.random()}`, From: '+447700900555', To: BIZ }), fixedClock(clock));

describe('calls follow availability settings', () => {
  it('busy override sends a call in hours straight to the menu', async () => {
    await insertEngineer(db, { businessNumber: BIZ, settings: { override: { mode: 'busy', until: END_WED } } });
    const xml = await incoming('2026-12-02T16:00:00Z');
    expect(xml).not.toContain('<Dial');
    expect(xml).toContain('Press 1');
  });

  it('free override rings Gary outside hours', async () => {
    await insertEngineer(db, { businessNumber: BIZ, settings: { override: { mode: 'free', until: END_WED } } });
    expect(await incoming('2026-12-02T10:00:00Z')).toContain('<Dial');
  });

  it('away changes the menu wording', async () => {
    await insertEngineer(db, { businessNumber: BIZ, settings: { away: { until: '2026-12-08' } } });
    const xml = await incoming('2026-12-02T16:00:00Z');
    expect(xml).toContain('Gary is away until Tuesday 8 December.');
    expect(xml).not.toContain('is on a job');
    expect(xml).not.toContain('<Dial');
  });

  it('snooze with no hours set comes back in 24 hours', async () => {
    const eng: Engineer = await insertEngineer(db, { settings: { answeringHours: [] } });
    const [e] = await withTenant(db, eng.id, (tx) => tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 5, phoneKind: 'mobile', installToken: 'tk' }).returning());
    await snoozeEnquiry(db, eng.id, e.id, fixedClock('2026-12-02T10:00:00Z'));
    const [row] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
    expect(row.snoozedUntil?.toISOString()).toBe('2026-12-03T10:00:00.000Z');
  });
});

describe('migration 0004 back-fills old settings', () => {
  it('adds the new keys without touching the old ones', async () => {
    const eng = await insertEngineer(db);
    await db.execute(sql`UPDATE engineers SET settings = settings - 'ringThrough' - 'override' - 'away' WHERE id = ${eng.id}`);
    await db.execute(sql.raw(readFileSync('src/db/migrations/0004_availability.sql', 'utf8')));
    const [row] = await db.select().from(engineers).where(eq(engineers.id, eng.id));
    expect(row.settings).toMatchObject({ ringThrough: true, override: null, away: null, ringSeconds: 20, callbackFrom: '15:00' });
  });
});
