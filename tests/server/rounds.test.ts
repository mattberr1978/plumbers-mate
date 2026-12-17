import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { documents, engineers, type Engineer } from '@/db/schema';
import { sql } from 'drizzle-orm';
import { roundsOf, saveRounds } from '@/server/rounds';
import { insertEngineer } from '../helpers';

let db: Db; let eng: Engineer;
beforeEach(async () => {
  db = await createTestDb();
  eng = await insertEngineer(db, { settings: { features: { serviceRounds: true } } });
});
const fresh = async () => (await db.select().from(engineers).where(eq(engineers.id, eng.id)))[0];


describe('saving your days', () => {
  it('saves visits a day and start time, and keeps other settings', async () => {
    const res = await saveRounds(db, eng, { perDay: 6, start: '08:00' });
    expect(res).toEqual({ ok: true });
    const after = await fresh();
    expect(roundsOf(after)).toEqual({ perDay: 6, start: '08:00' });
    expect(after.settings.callbackFrom).toBe(eng.settings.callbackFrom);
  });

  it('refuses nonsense', async () => {
    expect((await saveRounds(db, eng, { perDay: 0, start: '09:00' })).ok).toBe(false);
    expect((await saveRounds(db, eng, { perDay: 7, start: '13:00' })).ok).toBe(false);
    expect((await fresh()).settings.rounds).toBeUndefined();
  });

  it('SR5: keeps a London traffic setting of None, Normal or Heavy, and refuses anything else', async () => {
    expect(await saveRounds(db, eng, { perDay: 7, start: '09:00', trafficFactor: 1.5 })).toEqual({ ok: true });
    expect(roundsOf(await fresh()).trafficFactor).toBe(1.5);
    const kept = await fresh();
    expect(await saveRounds(db, kept, { perDay: 6, start: '09:00' })).toEqual({ ok: true });
    expect(roundsOf(await fresh()).trafficFactor).toBe(1.5); // not on the form → unchanged
    expect(await saveRounds(db, await fresh(), { perDay: 7, start: '09:00', trafficFactor: 1.3 })).toEqual({ ok: true });
    expect(roundsOf(await fresh()).trafficFactor).toBe(1.3);
    expect(await saveRounds(db, await fresh(), { perDay: 7, start: '09:00', trafficFactor: 1 })).toEqual({ ok: true });
    expect(roundsOf(await fresh()).trafficFactor).toBe(1);
    expect((await saveRounds(db, await fresh(), { perDay: 7, start: '09:00', trafficFactor: 2 })).ok).toBe(false);
    expect(roundsOf(await fresh()).trafficFactor).toBe(1);
  });

  it('does nothing with the feature off', async () => {
    const off = await insertEngineer(db, { settings: { features: { serviceRounds: false } } });
    expect((await saveRounds(db, off, { perDay: 7, start: '09:00' })).ok).toBe(false);
  });

  it('defaults: 7 a day from 9am', () => {
    expect(roundsOf(eng)).toEqual({ perDay: 7, start: '09:00' });
  });
});

