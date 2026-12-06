import type { BookingSlot } from './booking';

/** One job on the day, as far as planning cares. */
export interface PlanStop { id: string; outcode: string | null; slot: BookingSlot; time: string | null }
export interface DayPlan {
  /** Stop ids in the suggested driving order. */
  order: string[];
  /** Driving from the base to the first job and between jobs (not the drive home). */
  totalMinutes: number;
  /** True when the suggestion differs from the booked order. */
  changed: boolean;
  /** False when some leg couldn't be worked out, so the total is a minimum. */
  complete: boolean;
}

export type Minutes = (fromOutcode: string, toOutcode: string) => number | null;

/**
 * Suggest an order for one day. Exact-time jobs, jobs with no known place and the order of morning / afternoon /
 * evening never move; only runs of neighbouring jobs in the same slot are reordered, nearest-next from where
 * Gary will be (the base to start with). `stops` must already be in booked order.
 */
export function planDay(base: string, stops: PlanStop[], minutes: Minutes): DayPlan {
  const movable = (s: PlanStop) => s.slot !== 'exact' && s.outcode !== null;
  const order: PlanStop[] = [];
  let at = base;
  let total = 0;
  let complete = true;
  const drive = (s: PlanStop) => {
    if (s.outcode === null) { complete = false; return; }
    const m = minutes(at, s.outcode);
    if (m === null) complete = false; else total += m;
    at = s.outcode;
  };
  let i = 0;
  while (i < stops.length) {
    if (!movable(stops[i])) { order.push(stops[i]); drive(stops[i]); i++; continue; }
    let j = i;
    while (j < stops.length && movable(stops[j]) && stops[j].slot === stops[i].slot) j++;
    const left = stops.slice(i, j);
    while (left.length) {
      let best = 0;
      let bestM = Infinity;
      left.forEach((s, k) => { const m = minutes(at, s.outcode!) ?? Infinity; if (m < bestM) { bestM = m; best = k; } });
      const [next] = left.splice(best, 1);
      order.push(next); drive(next);
    }
    i = j;
  }
  const ids = order.map((s) => s.id);
  return { order: ids, totalMinutes: total, changed: ids.some((id, k) => id !== stops[k].id), complete };
}
