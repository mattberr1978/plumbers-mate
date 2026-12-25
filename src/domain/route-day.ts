/**
 * RD: Route day – the maths, no database. A day's list of addresses (15–40 is normal for contract work) with
 * AM (9–1) and PM (1–6) windows. The problem it solves: what to do next, in what order, so the AMs are all reached
 * by 1pm, the PMs get done after, and PMs near the morning route get a knock on the way.
 */
import type { Point } from './route';

export type Slot = 'am' | 'pm' | 'any';
export const SLOT_HOURS: Record<Slot, { from: number; to: number; label: string }> = {
  am: { from: 9 * 60, to: 13 * 60, label: 'AM 9–1' },
  pm: { from: 13 * 60, to: 18 * 60, label: 'PM 1–6' },
  any: { from: 9 * 60, to: 18 * 60, label: 'Any time' },
};
/** Assumed: about 15 minutes at each stop (a knock, or a quick job). Easy to change. */
export const MINUTES_PER_STOP = 15;
/** A PM this close to where Gary is (or is going next) in the morning is worth a knock on the way. */
export const CHANCE_IT_MINUTES = 4;

export type JobType = 'lgsr' | 'service' | 'repair' | 'other';
export const JOB_TYPES: [JobType, string][] = [['lgsr', 'Gas safety check'], ['service', 'Service'], ['repair', 'Repair'], ['other', 'Other']];
export interface ParsedStop { ref: string | null; address: string; postcode: string | null; slot: Slot; jobType: JobType | null }

// Reading the list lives in list-reader.ts; exported from here too for the callers that always had it.
export { jobTypeOf, parseList } from './list-reader';

export interface PlanStop { id: string; slot: Slot; point: Point | null }
export interface PlannedStop { id: string; eta: number; /** AM reached after 1pm, or PM after 6pm. */ late: boolean; /** A PM done before 1pm: knock and see. */ early: boolean; legMinutes: number | null }
export type Minutes = (a: Point, b: Point) => number;

/** Nearest-next from `from` through `stops`. Stops with no map point go at the end, in list order. */
function nearestNext(from: Point | null, stops: PlanStop[], minutes: Minutes): PlanStop[] {
  const left = stops.filter((s) => s.point);
  const out: PlanStop[] = [];
  let at = from;
  while (left.length) {
    let k = 0;
    if (at) { let best = Infinity; left.forEach((s, i) => { const m = minutes(at!, s.point!); if (m < best) { best = m; k = i; } }); }
    const [s] = left.splice(k, 1);
    out.push(s);
    at = s.point;
  }
  return [...out, ...stops.filter((s) => !s.point)];
}

/**
 * The rest of the day in order. Before 1pm: the AMs (and "any time") nearest-next from where Gary is, then the PMs
 * from the last AM. From 1pm: everything left, nearest-next (any AMs still open are now late). ETAs start at `now`
 * (or 9am), add the drive, and `perStop` minutes at each.
 */
export function planRest(from: Point | null, stops: PlanStop[], now: number, minutes: Minutes, perStop = MINUTES_PER_STOP): PlannedStop[] {
  const morning = now < SLOT_HOURS.am.to;
  const first = morning ? stops.filter((s) => s.slot !== 'pm') : stops;
  const second = morning ? stops.filter((s) => s.slot === 'pm') : [];
  const a = nearestNext(from, first, minutes);
  const lastA = [...a].reverse().find((s) => s.point)?.point ?? from;
  const order = [...a, ...nearestNext(lastA, second, minutes)];
  let t = Math.max(now, SLOT_HOURS.am.from);
  let at = from;
  return order.map((s) => {
    const leg = at && s.point ? minutes(at, s.point) : null;
    t += leg ?? 0;
    if (s.slot === 'pm' && t < SLOT_HOURS.pm.from && !morning) t = SLOT_HOURS.pm.from;
    const eta = t;
    t += perStop;
    if (s.point) at = s.point;
    return { id: s.id, eta, legMinutes: leg, late: eta > SLOT_HOURS[s.slot].to, early: s.slot === 'pm' && eta < SLOT_HOURS.pm.from };
  });
}

/** In the morning: PMs within a few minutes of where Gary is or where he's going next – worth a knock in passing. */
export function chanceIt(at: Point | null, next: Point | null, pms: PlanStop[], minutes: Minutes, limit = 3): string[] {
  const near = (p: Point) => [at, next].some((x) => x && minutes(x, p) <= CHANCE_IT_MINUTES);
  return pms.filter((s) => s.point && near(s.point)).sort((x, y) => minutes(at ?? next!, x.point!) - minutes(at ?? next!, y.point!)).slice(0, limit).map((s) => s.id);
}

/** "9:45" from minutes after midnight. */
export const clockText = (mins: number) => { const m = Math.round(mins); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
