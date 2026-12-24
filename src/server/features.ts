import { eq, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { engineers, type Engineer } from '@/db/schema';
import { FEATURES, featureOn, parseFeatureList, type FeatureDef } from '@/domain/features';
import { isDemo } from './demo';

const contextFor = (eng: Pick<Engineer, 'settings'>) => ({
  demo: isDemo(),
  overrides: eng.settings.features ?? {},
  envOn: parseFeatureList(process.env.FEATURES_ON),
  envOff: parseFeatureList(process.env.FEATURES_OFF),
});

/** Is this feature on for this engineer? Use on the server before showing or doing anything new. */
export function isFeatureOn<R extends Record<string, FeatureDef> = typeof FEATURES>(
  eng: Pick<Engineer, 'settings'>,
  key: keyof R & string,
  registry: R = FEATURES as unknown as R,
): boolean {
  // T1: no real address finder on the live copy yet, so the plain address boxes show even if it's switched on.
  if (key === 'addressFinder' && !isDemo()) return false;
  return featureOn(key, contextFor(eng), registry);
}

/** Switch a feature on or off for one engineer (the admin page). Other settings are untouched. */
export async function setFeature(db: Db, engId: string, key: string, on: boolean, registry: Record<string, FeatureDef> = FEATURES) {
  if (!Object.prototype.hasOwnProperty.call(registry, key)) throw new Error(`Unknown feature: ${key}`);
  // Change only this one flag in the database, so a setting saved at the same moment isn't lost.
  const patch = JSON.stringify({ [key]: on });
  const rows = await db
    .update(engineers)
    .set({ settings: sql`jsonb_set(${engineers.settings}, '{features}', coalesce(${engineers.settings}->'features', '{}'::jsonb) || ${patch}::jsonb)` })
    .where(eq(engineers.id, engId))
    .returning({ id: engineers.id });
  if (!rows.length) throw new Error('Engineer not found');
}

export function featureStates(eng: Pick<Engineer, 'settings'>, registry: Record<string, FeatureDef> = FEATURES) {
  return Object.entries(registry).map(([key, def]) => ({
    key,
    label: def.label,
    description: def.description,
    on: featureOn(key, contextFor(eng), registry),
    overridden: typeof eng.settings.features?.[key] === 'boolean',
  }));
}
