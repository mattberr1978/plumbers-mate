/**
 * SR1: "Your service days" – the areas Gary works in (from his records and customers' properties), and saving
 * which day he's usually in each. The planner is in src/domain/rounds.ts; B4 uses it in src/server/rebook.ts.
 */
import { and, gte, inArray, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, documents, properties, type Engineer } from '@/db/schema';
import { gsrFromContent } from '@/domain/gsr';
import { outcodeOf, roundDays, roundsProblems } from '@/domain/rounds';
import { addDays } from '@/domain/rebook';
import type { Point } from '@/domain/route';
import { londonDate, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { pointsFor } from './geo';
import { roundDay } from './round-day';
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

/** SR5: London traffic choices – none, normal (+30%, Assumed default), heavy (+50%). */
export const TRAFFIC_FACTORS = [1, 1.3, 1.5] as const;

/** Save Gary's service days. Areas with no day ticked are left out. London traffic is kept as it was if not given. */
export async function saveRounds(db: Db, eng: Engineer, input: RoundsSettings): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  if (!isFeatureOn(eng, 'serviceRounds')) return { ok: false, errors: ['Service days are switched off'] };
  const clean: RoundsSettings = {
    areas: (input.areas ?? [])
      .map((a) => ({ outcode: String(a.outcode ?? '').trim().toUpperCase(), days: [...new Set((a.days ?? []).map(Number))].sort() }))
      .filter((a) => a.days.length),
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

export interface ComingRoundDay { date: string; title: string; booked: number; pencilled: number; perDay: number; totalMinutes: number | null; estimated: boolean }

/**
 * SR3: the round days in the next few weeks (from Gary's service days, skipping bank holidays, days off and away days),
 * with how full each is and the day's driving (the same rule as the day page, SR5). Road times and routes here come
 * from the cache only (an estimate otherwise),
 * so the Jobs tab never waits on the road-times service – opening the day page fills the cache.
 */
export async function comingRoundDays(db: Db, p: Pick<Providers, 'geo' | 'postcodes'>, eng: Engineer, clock: Clock, weeks = 4, opts: { askRoad?: boolean } = {}): Promise<ComingRoundDay[]> {
  if (!isFeatureOn(eng, 'serviceRounds')) return [];
  const r = roundsOf(eng);
  if (!r.areas.length) return [];
  const today = londonDate(clock.now());
  const win = { earliest: today, latest: addDays(today, weeks * 7 - 1) };
  const s = eng.settings;
  const dates = [...new Set(r.areas.flatMap((a) => roundDays(r, a.outcode, win, s.workdays, s.away?.until ?? null)))].sort();
  if (!dates.length) return [];
  const inDiary = await withTenant(db, eng.id, (tx) =>
    tx.select({ date: bookings.bookedDate, status: bookings.status }).from(bookings)
      .where(and(inArray(bookings.status, ['booked', 'pencilled']), gte(bookings.bookedDate, dates[0]), lte(bookings.bookedDate, dates[dates.length - 1]))),
  );
  const geo = opts.askRoad ? p.geo : { ...p.geo, roadMinutes: async () => null, route: async () => null };
  const out: ComingRoundDay[] = [];
  for (const date of dates) {
    const booked = inDiary.filter((b) => b.date === date && b.status === 'booked').length;
    const pencilled = inDiary.filter((b) => b.date === date && b.status === 'pencilled').length;
    const day = await roundDay(db, { geo, postcodes: p.postcodes }, eng, date, clock);
    out.push({ date, title: day.title, booked, pencilled, perDay: r.perDay, totalMinutes: day.stops.length ? day.totalMinutes : null, estimated: day.estimated });
  }
  return out;
}

const FULL_POSTCODE = /[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/g;

/** SR3: one pin per customer postcode (saved properties and records), with that area's round day. No names or addresses. */
export async function customerPins(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer): Promise<{ point: Point; outcode: string; day: number | null }[]> {
  const [docs, props] = await withTenant(db, eng.id, async (tx) => [
    await tx.select({ address: documents.propertyAddress, content: documents.content }).from(documents)
      .where(and(inArray(documents.type, ['gas_safety_record', 'service_record']), inArray(documents.status, ['sent', 'paid']))),
    await tx.select({ address: properties.address, postcode: properties.postcode }).from(properties),
  ] as const);
  const texts = [...docs.map((d) => gsrFromContent(d.content)?.propertyAddress || d.address || ''), ...props.map((x) => `${x.address} ${x.postcode ?? ''}`)];
  const postcodes = texts.flatMap((t) => t.toUpperCase().match(FULL_POSTCODE)?.slice(-1) ?? []);
  const pts = await pointsFor(db, p, postcodes);
  const areas = roundsOf(eng).areas;
  return [...pts].map(([pc, point]) => {
    const outcode = pc.split(' ')[0];
    return { point, outcode, day: areas.find((a) => a.outcode === outcode)?.days[0] ?? null };
  });
}
