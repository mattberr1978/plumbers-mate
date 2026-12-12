/**
 * SR1: "Your service days" – the areas Gary works in (from his records and customers' properties), and saving
 * which day he's usually in each. The planner is in src/domain/rounds.ts; B4 uses it in src/server/rebook.ts.
 */
import { and, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { documents, properties, type Engineer } from '@/db/schema';
import { gsrFromContent } from '@/domain/gsr';
import { outcodeOf, roundsProblems } from '@/domain/rounds';
import { DEFAULT_ROUNDS, type RoundsSettings } from '@/domain/types';
import type { PostcodeLookup } from '@/providers/types';
import { isFeatureOn } from './features';
import { mergeSettings } from './settings';

export interface AreaCount { outcode: string; areaName: string | null; count: number; suggestedDay: number | null }

const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** Gary's service days, or the defaults. */
export const roundsOf = (eng: Engineer): RoundsSettings => ({ ...DEFAULT_ROUNDS, ...(eng.settings.rounds ?? {}) });

/**
 * Each area: sent records plus saved properties there, most first. `suggestedDay` is the weekday most of that
 * area's past checks fell on, if it covers at least half of them (Mon–Sat only).
 */
export async function areaCounts(db: Db, eng: Engineer, postcodes?: PostcodeLookup): Promise<AreaCount[]> {
  const [docs, props] = await withTenant(db, eng.id, async (tx) => [
    await tx.select({ address: documents.propertyAddress, content: documents.content }).from(documents)
      .where(and(inArray(documents.type, ['gas_safety_record', 'service_record']), inArray(documents.status, ['sent', 'paid']))),
    await tx.select({ address: properties.address, postcode: properties.postcode }).from(properties),
  ] as const);
  const areas = new Map<string, { count: number; days: number[]; sample: string }>();
  const add = (text: string, day: number | null) => {
    const oc = outcodeOf(text);
    if (!oc) return;
    const a = areas.get(oc) ?? { count: 0, days: [], sample: text };
    a.count++;
    if (day !== null) a.days.push(day);
    areas.set(oc, a);
  };
  for (const d of docs) {
    const r = gsrFromContent(d.content);
    if (!r) continue;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(r.checkDate) ? weekday(r.checkDate) : null;
    add(r.propertyAddress || d.address || '', day && day <= 6 ? day : null);
  }
  for (const p of props) add(`${p.address} ${p.postcode ?? ''}`, null);

  const out: AreaCount[] = [];
  for (const [outcode, a] of areas) {
    const tally = new Map<number, number>();
    for (const d of a.days) tally.set(d, (tally.get(d) ?? 0) + 1);
    const [best] = [...tally].sort((x, y) => y[1] - x[1] || x[0] - y[0]);
    const suggestedDay = best && best[1] * 2 >= a.days.length ? best[0] : null;
    const pc = a.sample.toUpperCase().match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/g)?.pop() ?? null;
    const areaName = postcodes && pc ? ((await postcodes.lookup(pc).catch(() => null))?.areaName ?? null) : null;
    out.push({ outcode, areaName, count: a.count, suggestedDay });
  }
  return out.sort((x, y) => y.count - x.count || x.outcode.localeCompare(y.outcode, 'en', { numeric: true }));
}

/** Save Gary's service days. Areas with no day ticked are left out. */
export async function saveRounds(db: Db, eng: Engineer, input: RoundsSettings): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  if (!isFeatureOn(eng, 'serviceRounds')) return { ok: false, errors: ['Service days are switched off'] };
  const clean: RoundsSettings = {
    areas: (input.areas ?? [])
      .map((a) => ({ outcode: String(a.outcode ?? '').trim().toUpperCase(), days: [...new Set((a.days ?? []).map(Number))].sort() }))
      .filter((a) => a.days.length),
    perDay: Number(input.perDay),
    start: String(input.start ?? ''),
  };
  const errors = roundsProblems(clean, eng.settings.workdays);
  if (errors.length) return { ok: false, errors };
  await mergeSettings(db, eng.id, { rounds: clean });
  return { ok: true };
}
