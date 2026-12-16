/**
 * BS: suggest a time for a new job on a day that already has jobs – the gap that adds the least driving, so Gary
 * slots it in along the way instead of criss-crossing. Pure maths; times are minutes after midnight (London).
 */
import type { Point } from './route';

export interface DayStop { startMin: number; endMin: number; point: Point | null; name: string }
export interface SlotSuggestion { startMin: number; /** Extra driving minutes this job adds to the day (null = unknown). */ extra: number | null; after: string | null; before: string | null }

/** Assumed working day for suggestions: 8am to 5pm, on the quarter hour. */
export const DAY_START = 8 * 60;
export const DAY_END = 17 * 60;
const STEP = 15;
const up = (m: number) => Math.ceil(m / STEP) * STEP;

/**
 * The best gap for a job of `length` minutes at `at`. Each gap between two jobs (or before the first / after the last)
 * is tried: it must leave time to drive in, do the job and drive on to the next one. The one adding the least driving
 * wins, earliest first on a tie. Null when nothing fits (the day is full).
 */
export function bestSlot(home: Point | null, stops: DayStop[], at: Point | null, length: number, minutes: (a: Point, b: Point) => number, opts: { notBefore?: number; dayStart?: number; dayEnd?: number } = {}): SlotSuggestion | null {
  const start = Math.max(opts.dayStart ?? DAY_START, up(opts.notBefore ?? 0));
  const end = opts.dayEnd ?? DAY_END;
  const sorted = [...stops].sort((a, b) => a.startMin - b.startMin);
  const d = (a: Point | null, b: Point | null) => (a && b ? minutes(a, b) : 0);
  let best: SlotSuggestion | null = null;
  for (let i = 0; i <= sorted.length; i++) {
    const prev = i > 0 ? sorted[i - 1] : null;
    const next = i < sorted.length ? sorted[i] : null;
    const prevPoint = prev ? prev.point : home;
    const nextPoint = next ? next.point : home;
    const earliest = up(Math.max(start, prev ? prev.endMin + d(prev.point, at) : start));
    const latest = next ? next.startMin - d(at, next.point) - length : end - length;
    if (earliest > latest) continue;
    const extra = at ? d(prevPoint, at) + d(at, nextPoint) - d(prevPoint, nextPoint) : null;
    const better = !best || (extra ?? Infinity) < (best.extra ?? Infinity) || ((extra ?? Infinity) === (best.extra ?? Infinity) && earliest < best.startMin);
    if (better) best = { startMin: earliest, extra: extra === null ? null : Math.max(0, Math.round(extra)), after: prev?.name ?? null, before: next?.name ?? null };
  }
  return best;
}

/** "09:15" from minutes after midnight. */
export const hhmmOf = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
