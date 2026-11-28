import { describe, it, expect, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { engineers, type Engineer } from '@/db/schema';
import type { FeatureDef } from '@/domain/features';
import { isFeatureOn, setFeature, featureStates } from '@/server/features';
import { insertEngineer } from '../helpers';

const REG = { newThing: { label: 'New thing', description: 'Something new', demo: false, live: false } } satisfies Record<string, FeatureDef>;
let db: Db; let eng: Engineer;
const fresh = async () => (await db.select().from(engineers).where(eq(engineers.id, eng.id)))[0];
beforeEach(async () => { db = await createTestDb(); eng = await insertEngineer(db); });

describe('feature flags for an engineer', () => {
  it('switching a feature on is saved for that engineer only and keeps their other settings', async () => {
    const other = await insertEngineer(db);
    await setFeature(db, eng.id, 'newThing', true, REG);
    const after = await fresh();
    expect(isFeatureOn(after, 'newThing', REG)).toBe(true);
    expect(after.settings.callbackFrom).toBe(eng.settings.callbackFrom);
    expect(isFeatureOn(other, 'newThing', REG)).toBe(false);
    await setFeature(db, eng.id, 'newThing', false, REG);
    expect(isFeatureOn(await fresh(), 'newThing', REG)).toBe(false);
  });

  it('refuses to save a feature that does not exist', async () => {
    await expect(setFeature(db, eng.id, 'nope', true, REG)).rejects.toThrow(/Unknown feature/);
  });

  it('lists every feature with its state for the admin page', async () => {
    await setFeature(db, eng.id, 'newThing', true, REG);
    expect(featureStates(await fresh(), REG)).toEqual([{ key: 'newThing', label: 'New thing', description: 'Something new', on: true, overridden: true }]);
  });
});
