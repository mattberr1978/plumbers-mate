import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { customers, documents, engineers, properties, type Engineer } from '@/db/schema';
import { blankRecord } from '@/domain/gsr';
import { fakePostcodeLookup } from '@/providers/fake/geo';
import { areaCounts, roundsOf, saveRounds } from '@/server/rounds';
import { insertEngineer } from '../helpers';

let db: Db; let eng: Engineer; let n = 0;
beforeEach(async () => {
  db = await createTestDb();
  eng = await insertEngineer(db, { settings: { features: { serviceRounds: true } } });
});
const fresh = async () => (await db.select().from(engineers).where(eq(engineers.id, eng.id)))[0];

async function record(address: string, checkDate: string, status: 'sent' | 'draft' = 'sent') {
  const r = { ...blankRecord(checkDate), propertyAddress: address };
  await withTenant(db, eng.id, (tx) => tx.insert(documents).values({
    engineerId: eng.id, type: 'gas_safety_record', number: `R${++n}`, customerName: 'Lena Landlord', propertyAddress: address,
    content: { record: r }, status, keepUntil: new Date('2030-01-01'),
  }));
}

describe('the areas Gary works in', () => {
  it('counts records and properties per area, most first, and suggests the usual day', async () => {
    await record('4 Elm Road, SE12 9XX', '2026-11-10'); // Tue
    await record('8 Ash Close, SE12 8QQ', '2026-11-17'); // Tue
    await record('1 Pine Row, SE12 8AB', '2026-11-24'); // Tue
    await record('2 Birch Way, SE9 4AB', '2026-11-11'); // Wed
    await record('3 Birch Way, SE9 4AB', '2026-11-12'); // Thu
    await record('5 Birch Way, SE9 4AB', '2026-11-13'); // Fri
    await record('9 Draft Lane, SE3 7AA', '2026-11-13', 'draft'); // not sent: not counted
    await withTenant(db, eng.id, async (tx) => {
      const [c] = await tx.insert(customers).values({ engineerId: eng.id, name: 'Sam Customer' }).returning();
      await tx.insert(properties).values({ engineerId: eng.id, customerId: c.id, address: '7 Cedar Road', postcode: 'SE12 0ZZ' });
    });
    expect(await areaCounts(db, eng, fakePostcodeLookup())).toEqual([
      { outcode: 'SE12', areaName: 'Lee', count: 4, suggestedDay: 2 },
      { outcode: 'SE9', areaName: 'Eltham', count: 3, suggestedDay: null }, // no day covers half
    ]);
  });

  it('nothing yet → no areas', async () => {
    expect(await areaCounts(db, eng)).toEqual([]);
  });
});

describe('saving service days', () => {
  it('saves the areas with a day ticked, and keeps other settings', async () => {
    const res = await saveRounds(db, eng, { areas: [{ outcode: 'se12', days: [2] }, { outcode: 'SE9', days: [] }], perDay: 6, start: '08:00' });
    expect(res).toEqual({ ok: true });
    const after = await fresh();
    expect(roundsOf(after)).toEqual({ areas: [{ outcode: 'SE12', days: [2] }], perDay: 6, start: '08:00' });
    expect(after.settings.callbackFrom).toBe(eng.settings.callbackFrom);
  });

  it('refuses nonsense', async () => {
    expect((await saveRounds(db, eng, { areas: [], perDay: 0, start: '09:00' })).ok).toBe(false);
    expect((await saveRounds(db, eng, { areas: [{ outcode: 'SE12 9XX', days: [2] }], perDay: 7, start: '09:00' })).ok).toBe(false);
    expect((await saveRounds(db, eng, { areas: [{ outcode: 'SE12', days: [0] }], perDay: 7, start: '09:00' })).ok).toBe(false);
    expect((await fresh()).settings.rounds).toBeUndefined();
  });

  it('does nothing with the feature off', async () => {
    const off = await insertEngineer(db, { settings: { features: { serviceRounds: false } } });
    expect((await saveRounds(db, off, { areas: [], perDay: 7, start: '09:00' })).ok).toBe(false);
  });

  it('defaults: 7 a day from 9am', () => {
    expect(roundsOf(eng)).toEqual({ areas: [], perDay: 7, start: '09:00' });
  });
});
