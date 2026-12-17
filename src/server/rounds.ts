/**
 * Gary's day settings: visits a day, start time and London traffic. Days build up on their own (no fixed service
 * days by area since 16 Dec 2026) – the planner is in src/domain/rounds.ts; B4 uses it in src/server/rebook.ts.
 */
import type { Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { roundsProblems } from '@/domain/rounds';
import { DEFAULT_ROUNDS, type RoundsSettings } from '@/domain/types';
import { isFeatureOn } from './features';
import { mergeSettings } from './settings';

/** Gary's day settings, or the defaults. Any old service-day areas still stored are dropped. */
export const roundsOf = (eng: Engineer): RoundsSettings => {
  const { areas: _old, ...rest } = { ...DEFAULT_ROUNDS, ...(eng.settings.rounds ?? {}) };
  return rest;
};

export const TRAFFIC_FACTORS = [1, 1.3, 1.5] as const;

/** Save Gary's day settings. London traffic is kept as it was if not given. */
export async function saveRounds(db: Db, eng: Engineer, input: RoundsSettings): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  if (!isFeatureOn(eng, 'serviceRounds')) return { ok: false, errors: ['Day planning is switched off'] };
  const clean: RoundsSettings = {
    perDay: Number(input.perDay),
    start: String(input.start ?? ''),
  };
  const traffic = input.trafficFactor ?? eng.settings.rounds?.trafficFactor;
  if (traffic !== undefined) clean.trafficFactor = Number(traffic);
  const errors = roundsProblems(clean, eng.settings.workdays);
  if (clean.trafficFactor !== undefined && !(TRAFFIC_FACTORS as readonly number[]).includes(clean.trafficFactor)) errors.push('Pick None, Normal or Heavy for London traffic');
  if (errors.length) return { ok: false, errors };
  await mergeSettings(db, eng.id, { rounds: clean });
  return { ok: true };
}

