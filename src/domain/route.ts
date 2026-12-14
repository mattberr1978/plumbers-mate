/**
 * SR3: route maths for a round day – distances, the "about" estimate, legs in visiting order and a good order.
 * Pure. Index 0 is always home (the engineer's base); `grid[i][j]` is road minutes from i to j, or null if unknown.
 */
export interface Point { lat: number; lng: number }
export interface Leg { from: number; to: number; minutes: number | null; estimated: boolean }

/** Estimate when there are no road times (Assumed): straight line × 1.4 for the roads, at 32 km/h (about 20 mph in town). */
export const ROAD_FACTOR = 1.4;
export const TOWN_KMH = 32;
export const MIN_ESTIMATE = 3;

const rad = (d: number) => (d * Math.PI) / 180;

/** Straight-line (great-circle) distance in km. */
export function straightKm(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** "About" driving minutes between two points: at least 3, rounded. */
export function estimateMinutes(a: Point, b: Point): number {
  return Math.max(MIN_ESTIMATE, Math.round(((straightKm(a, b) * ROAD_FACTOR) / TOWN_KMH) * 60));
}

/** Legs for stops in the given order, starting at index 0 (home). The total counts the known legs only. */
export function routeLegs(order: number[], grid: (number | null)[][], estimated: boolean): { legs: Leg[]; total: number; complete: boolean } {
  const legs: Leg[] = [];
  for (let i = 1; i < order.length; i++) {
    const minutes = grid[order[i - 1]]?.[order[i]] ?? null;
    legs.push({ from: order[i - 1], to: order[i], minutes, estimated });
  }
  return { legs, total: legs.reduce((n, l) => n + (l.minutes ?? 0), 0), complete: legs.every((l) => l.minutes !== null) };
}

/** A leg with no time counts as an hour, so unknown places go last rather than first. */
const UNKNOWN = 60;
const cost = (order: number[], grid: (number | null)[][]) => {
  let n = 0;
  for (let i = 1; i < order.length; i++) n += grid[order[i - 1]]?.[order[i]] ?? UNKNOWN;
  return n;
};

/**
 * A good visiting order: nearest-next from home, then 2-opt (and swaps) until nothing shorter turns up.
 * Home (0) stays first; stops in `locked` keep their positions. Meant for a day's round (12 stops or fewer).
 */
export function bestOrder(grid: (number | null)[][], locked: Set<number> = new Set()): number[] {
  const n = grid.length;
  if (n <= 2) return [...Array(n).keys()];
  const fixed = (pos: number) => pos === 0 || locked.has(pos);
  const free = new Set([...Array(n).keys()].filter((i) => !fixed(i)));
  const order: number[] = [0];
  for (let pos = 1; pos < n; pos++) {
    if (fixed(pos)) { order.push(pos); continue; }
    const prev = order[pos - 1];
    let best = -1;
    for (const s of free) if (best < 0 || (grid[prev][s] ?? UNKNOWN) < (grid[prev][best] ?? UNKNOWN)) best = s;
    free.delete(best);
    order.push(best);
  }
  const movable = [...Array(n).keys()].filter((pos) => !fixed(pos));
  let better = true;
  while (better) {
    better = false;
    for (let a = 0; a < movable.length; a++) {
      for (let b = a + 1; b < movable.length; b++) {
        const [i, j] = [movable[a], movable[b]];
        const tries: number[][] = [];
        const swapped = [...order];
        [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
        tries.push(swapped);
        // 2-opt: reverse the stretch between them, if nothing in it is locked.
        if (movable.slice(a, b + 1).length === j - i + 1) tries.push([...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)]);
        for (const t of tries) {
          if (cost(t, grid) < cost(order, grid)) { order.splice(0, n, ...t); better = true; }
        }
      }
    }
  }
  return order;
}

/** About 15 metres in degrees of latitude. */
const NUDGE = 0.000135;

/** Pins at the same spot (flats, a landlord's batch) are nudged ~15 m apart round a circle, so each shows. */
export function spread(points: Point[]): Point[] {
  const seen = new Map<string, number>();
  return points.map((p) => {
    const key = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
    const k = seen.get(key) ?? 0;
    seen.set(key, k + 1);
    if (k === 0) return p;
    const angle = (k - 1) * (Math.PI / 3);
    return { lat: p.lat + NUDGE * Math.cos(angle), lng: p.lng + (NUDGE * Math.sin(angle)) / Math.cos(rad(p.lat)) };
  });
}

/**
 * SR5: London. Postcode areas (the leading letters) inside Greater London, Assumed. Traffic is added to legs with
 * either end in one, and the estimate is slower there.
 */
export const LONDON_AREAS: readonly string[] = ['E', 'EC', 'N', 'NW', 'SE', 'SW', 'W', 'WC', 'BR', 'CR', 'DA', 'EN', 'HA', 'IG', 'KT', 'RM', 'SM', 'TW', 'UB'];
/** Assumed: about 12 mph across London. */
export const LONDON_KMH = 20;
/** Assumed: "Normal" London traffic adds 30%. */
export const DEFAULT_TRAFFIC_FACTOR = 1.3;

/** Is this postcode (or district, "SE12") in a London postcode area? */
export function isLondon(postcodeOrOutcode: string | null): boolean {
  const area = (postcodeOrOutcode ?? '').trim().toUpperCase().match(/^[A-Z]{1,2}(?=\d)/)?.[0];
  return !!area && LONDON_AREAS.includes(area);
}

/** "About" driving minutes, slower in London (20 km/h) than elsewhere (32 km/h). At least 3. */
export function estimateMinutesAt(a: Point, b: Point, london: boolean): number {
  return Math.max(MIN_ESTIMATE, Math.round(((straightKm(a, b) * ROAD_FACTOR) / (london ? LONDON_KMH : TOWN_KMH)) * 60));
}

/** London traffic on top of a road (or estimated) time: × factor when in London, rounded, never under 1 minute. */
export function trafficMinutes(minutes: number, london: boolean, factor = DEFAULT_TRAFFIC_FACTOR): number {
  return Math.max(1, Math.round(london ? minutes * factor : minutes));
}

/** At most `max` points of a route line, evenly picked, always keeping the first and last. */
export function thinLine(coords: [number, number][], max = 500): [number, number][] {
  if (coords.length <= max) return coords;
  if (max < 2) return coords.slice(0, Math.max(0, max));
  const out: [number, number][] = [];
  for (let k = 0; k < max; k++) out.push(coords[Math.round((k * (coords.length - 1)) / (max - 1))]);
  return out;
}
