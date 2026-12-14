# SR5 · Real roads on the round map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The round day map draws the actual driving route along the roads, the leg times come from that same route, London traffic is allowed for, and when there's no road data the map says so with a dashed line.

**Architecture:** `Geo` gains `route(points)`. The live version uses the OpenRouteService Directions API (one request per day, in visiting order) and returns the road line and per-leg seconds. A new cache table keeps a day's route keyed by its ordered postcodes. `roundDay` uses the route for the leg minutes and passes the line to `RoundMap`, which draws it solid (road) or dashed (straight-line fallback). A pure `trafficMinutes` applies a London traffic factor from settings.

**Tech Stack:** Next.js 15 / TypeScript, Drizzle + PGlite, MapLibre GL, Vitest, Playwright journeys.

**Spec:** Matt, 14 Dec 2026: "The route planner is as the crow flies – this doesn't work so well in London." Agreed fixes: real route line, times from the same route, a London traffic allowance (Assumed +30%), a slower London estimate and a dashed "no road data" line. **Needs:** SR3 (merged).

## Global Constraints

- ORS Directions: `POST {OPENROUTESERVICE_URL}/v2/directions/driving-car/geojson`, header `authorization: <key>`, body `{ coordinates: [[lng,lat],…] }` in visiting order. The base URL in Render is `https://api.heigit.org/openrouteservice`. At most **50** points per request (a day is far below). The 5 s hard limit (`withHardLimit`) applies. Only map points are sent, never names.
- Leg seconds come from `features[0].properties.segments[i].duration`; the line comes from `features[0].geometry.coordinates`. Keep at most ~500 line points (thin evenly) so the page stays light.
- **London traffic (Assumed):** `settings.rounds.trafficFactor`, default **1.3**, applied to a leg when either end's postcode area is in London: `E EC N NW SE SW W WC BR CR DA EN HA IG KT RM SM TW UB`. Shown on Service days as "London traffic: add 30% (normal / heavy / none)" → 1.3 / 1.5 / 1.0. Applied to road times **and** estimates. Never applied twice: the cache stores raw ORS minutes, and the factor is applied when reading.
- **Estimate:** London areas use **20 km/h**; elsewhere keep `TOWN_KMH` (32). Road factor 1.4 unchanged.
- **Demo honesty:** the fake geo's `roadMinutes` and `route` return **null**, so the demo shows estimates with a dashed line and "Times are estimates" unless `GEO=live`. Remove the fake's "estimate × 1.15 pretending to be road" (SR3 Task 2). The footer text "Demo driving times." goes.
- The line is solid when it's a road route and dashed (`line-dasharray`) when it's straight. A small label under the map says "Straight line – no road data" in the dashed case.

## Review Focus

1. **ORS returns a route for only some legs, or fewer segments than legs** → the whole day falls back to estimates with a dashed line; no mixed half-road line.
2. **A stop has no map point** → the route is asked for the stops that have points, in order. That stop's legs show "—" and the total says "at least".
3. **Same postcode twice in a row** (flats, landlord batch) → ORS gets both points; a 0-second segment shows as "1 min", never "0 min".
4. **"Tidy the order" moves stops** → the cached route for the old order is not used (the key is the ordered postcodes, so a new order is a new key).
5. **Traffic factor set to "none"** → road minutes are shown exactly as ORS gave them.

---

### Task 1: London maths (pure)

**Files:**
- Modify: `src/domain/route.ts`, `src/domain/types.ts` (`RoundsSettings.trafficFactor?: number`)
- Test: `tests/domain/route.test.ts`

**Interfaces:**
- Produces:
```ts
export const LONDON_AREAS: readonly string[]; // the list in Global Constraints
export function isLondon(postcodeOrOutcode: string | null): boolean;    // postcode area = leading letters
export function estimateMinutesAt(a: Point, b: Point, london: boolean): number;  // 20 km/h in London, else TOWN_KMH
export function trafficMinutes(minutes: number, london: boolean, factor = 1.3): number; // round(min × factor) when london, min 1
export function thinLine(coords: [number, number][], max = 500): [number, number][];   // keeps first and last
```

- [ ] **Step 1: Failing tests**
```ts
expect(isLondon('SE12 8AA')).toBe(true); expect(isLondon('BR1')).toBe(true); expect(isLondon('S70 1AA')).toBe(false); expect(isLondon(null)).toBe(false);
const lee = { lat: 51.4486, lng: 0.0106 }, eltham = { lat: 51.4504, lng: 0.0526 };
expect(estimateMinutesAt(lee, eltham, true)).toBe(12);   // 2.92 km × 1.4 / 20 × 60 = 12.3
expect(estimateMinutesAt(lee, eltham, false)).toBe(8);
expect(trafficMinutes(10, true)).toBe(13); expect(trafficMinutes(10, false)).toBe(10); expect(trafficMinutes(10, true, 1)).toBe(10); expect(trafficMinutes(0, true)).toBe(1);
expect(thinLine(Array.from({ length: 1001 }, (_, i) => [i, i] as [number, number]), 500)).toHaveLength(500);
```
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS. Step 5: commit `feat(SR5): London traffic and slower London estimates`.

### Task 2: Route from OpenRouteService, cached

**Files:**
- Modify: `src/providers/types.ts` (`Geo`), `src/providers/geo/live.ts`, `src/providers/geo/fake.ts`, `src/server/geo.ts`, `src/db/schema.ts`
- Create: `src/db/migrations/0028_day_routes.sql`
- Test: `tests/providers/geo-live.test.ts`, `tests/server/geo.test.ts`

**Interfaces:**
- Produces:
```ts
// Geo gains:
route(points: Point[]): Promise<{ legSeconds: number[]; line: [number, number][] } | null>;   // legSeconds.length === points.length - 1, else null
// server/geo.ts
export async function dayRoute(db: Db, p: Pick<Providers, 'geo'>, stops: { postcode: string; point: Point }[], now?: Date): Promise<{ legMinutes: number[]; line: [number, number][] } | null>;
```
- Table `day_routes(route_key text pk, leg_minutes jsonb not null, line jsonb not null, fetched_at timestamptz not null)`. `route_key` = the ordered tidied postcodes joined with `>`. Kept 30 days. Global cache, postcodes only (like `drive_minutes`).

- [ ] Step 1: failing tests – the live `route` posts the points in order as `[lng, lat]` to `…/v2/directions/driving-car/geojson` with the key header, returns seconds and a thinned line; returns **null** on a non-200, on a segment count that doesn't match, with no key or URL, or past 5 s. `dayRoute` reads the cache first, calls once on a miss, stores raw minutes (`ceil(seconds/60)`, min 1), and stores nothing on null. Fake `route` and `roadMinutes` → null.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS (fix the SR3 tests that expected the fake's ×1.15 numbers: they now expect estimates). Step 5: commit `feat(SR5): road route from OpenRouteService, cached by day`.

### Task 3: The day page uses the route

**Files:**
- Modify: `src/server/round-day.ts` (`roundDay`, and `RoundDay` gains `line: { coords: [number, number][]; road: boolean } | null`), `src/components/inbox/round-map.tsx` (prop `line` becomes `{ coords; road }`), `src/app/(engineer)/inbox/jobs/day/[date]/page.tsx`, `src/server/rounds.ts` (`comingRoundDays` totals use the same rule)
- Test: `tests/server/round-day.test.ts`, journey checks in `scripts/uat-journeys/rounds-map.cjs`

- [ ] **Step 1: failing tests** (with a fake geo whose `route` returns fixed seconds):
  - legs = the route's minutes after `trafficMinutes` (London stops ×1.3), total = their sum, `estimated: false`, `line.road: true`;
  - route null → legs from `estimateMinutesAt` with the traffic factor, `estimated: true`, `line = { coords: the pins in order, road: false }`;
  - `trafficFactor: 1` → raw minutes;
  - a stop with no point is skipped in the route and gets `legMinutes: null`, `complete: false`.
- [ ] Step 2: FAIL. Step 3: implement. Use `minutesGrid` only for "Tidy the order" and "Fill this day" (they need every pair). The leg list uses `dayRoute`. In `RoundMap`, draw `line.coords` and add `'line-dasharray': [2, 2]` when `!line.road`.
- [ ] Step 4: page text – footer "Road times from OpenRouteService, with London traffic added." / "Times are estimates – straight line, no road data." The label "Straight line – no road data" sits under the map when dashed. Drop "Demo driving times."
- [ ] Step 5: journeys – `RM5` demo (no GEO): the day page says "Times are estimates" and shows the "Straight line" label. Unit tests and journeys PASS. Commit `feat(SR5): map follows the roads, times from the same route`.

### Task 4: London traffic setting

**Files:**
- Modify: `src/app/(engineer)/inbox/settings/rounds/page.tsx`, `src/server/rounds.ts` (`saveRounds` accepts `trafficFactor` ∈ {1, 1.3, 1.5})
- Test: `tests/server/rounds.test.ts`, journey `SD2`

- [ ] Step 1: failing test – `saveRounds` keeps 1.3 and rejects 2.
- [ ] Step 2: FAIL. Step 3: three chips under "Services a day": **London traffic** — None · Normal (+30%) · Heavy (+50%), Normal ticked by default, with the line "Road maps don't know about traffic. This adds time in London on weekdays." Shown only when any of his areas is in London.
- [ ] Step 4: PASS, journey `SD2` (pick Heavy, save, reload, still Heavy). Commit `feat(SR5): London traffic setting`.
