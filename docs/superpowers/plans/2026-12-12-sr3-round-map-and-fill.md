# SR3 · Round map, driving times and "Fill this day" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each round day gets its own page: a map with numbered stops in visiting order, the drive between each stop and the day's total, and a Directions button per stop. The Jobs tab lists the coming round days ("Tue 14 Jan · Lee & Eltham · 5 of 7 · 38 min driving"). A day with gaps offers them to nearby customers who are due, in one tap.

**Architecture:** A new `geo` provider (postcode → map point, and road minutes between points) with a free real version (postcodes.io + OpenRouteService) and a fake one for demo/CI. Answers are cached in two new tables. Pure route maths sits in `src/domain/route.ts`. The map is a client component using MapLibre GL with OpenFreeMap tiles, loaded only on the day page. The existing `TravelTime` provider gets a real version built on `geo`, so live engineers stop getting the SE12 demo table.

**Tech Stack:** Next.js 15 / React 19 / TypeScript / Tailwind v4, Drizzle + PGlite, Vitest, Playwright journeys, `maplibre-gl` (new dependency, the only one).

**Spec:** Chat with Matt, 12 Dec 2026 ("a map of the rounds per day and driving time estimated between each one"), plus project doc `plan/simplify-and-service-rounds.md`, Part 2, "What Gary sees". **Needs:** SR1 (merged). SR2 for Task 6 only.

## Global Constraints

- Flag `serviceRounds` (from SR1). The day page and map work for any booked day, but only show in the UI while the flag is on.
- **Map tiles:** OpenFreeMap, style `https://tiles.openfreemap.org/styles/liberty`. Free, no key. Show the OpenStreetMap attribution the style carries. No other map provider.
- **Postcode → point:** postcodes.io (`POST https://api.postcodes.io/postcodes`, up to 100 per call; outcodes via `/outcodes/{outcode}`). No key.
- **Road minutes:** OpenRouteService Matrix, `driving-car`, one request per day page at most. Key from env `OPENROUTESERVICE_API_KEY`. Base URL from env `OPENROUTESERVICE_URL`. The old `api.openrouteservice.org` address shuts down in November 2026, so take the current base URL from the ORS docs when you build. Never put the key in code, tests or logs.
- **Which geo:** env `GEO=live` uses the real version (postcodes.io always, ORS only if the key is set). Missing or `fake` uses the fake. **CI and tests never call the network.**
- **Fallback when ORS is missing, fails or is over quota:** estimate = straight-line km × 1.4 at 32 km/h (≈20 mph), at least 3 min, rounded. Shown with "about", e.g. "about 12 min". Hard limit of 5 s on ORS via `withHardLimit` (`src/providers/hard-limit.ts`).
- **Privacy:** only postcodes leave the app. Never names, house numbers or phone numbers.
- **Cache:** points for 365 days, road minutes for 90 days. Postcodes stored tidied (`tidyPostcode`).
- **Directions button:** reuse E2's directions link builder (grep `directions` in `src/domain/phone-apps*` / `src/server/phone-apps*`). One button per stop, never a multi-stop link (Google allows only 3 stops from a phone browser).
- **CSP** (`src/lib/security-headers.ts`): add `https://tiles.openfreemap.org` to `connect-src` and `img-src`, and add `worker-src 'self' blob:`. Nothing else.

## Review Focus

1. **A day where a stop has no postcode, or postcodes.io doesn't know it** → that stop is listed with "no map point". The other stops still map, and the total says "at least".
2. **ORS returns an error or 429 (over quota)** → "about" times from the estimate. The page still loads in under ~6 s, and nothing is cached from the failed call.
3. **Phone without WebGL** (old Android) → no map, the list with times still shows, no error.
4. **Two stops at the same postcode** (flats, a landlord batch) → separate numbered pins, slightly offset so both show, with a 0–2 min leg between them.
5. **Day page for a date with one visit** → map, one leg from base, no "Tidy order" button.

---

### Task 1: Route maths (pure)

**Files:**
- Create: `src/domain/route.ts`
- Test: `tests/domain/route.test.ts`

**Interfaces:**
- Produces:
```ts
export interface Point { lat: number; lng: number }
export function straightKm(a: Point, b: Point): number;            // haversine
export function estimateMinutes(a: Point, b: Point): number;        // km × 1.4 / 32 km/h × 60, min 3, rounded
export interface Leg { from: number; to: number; minutes: number | null; estimated: boolean }
/** Legs for stops in the given order, starting at index 0 (the base). `grid[i][j]` = minutes or null. */
export function routeLegs(order: number[], grid: (number | null)[][], estimated: boolean): { legs: Leg[]; total: number; complete: boolean };
/** Nearest-next then 2-opt, base (0) fixed first; stops in `locked` keep their positions. Only for ≤ 12 stops. */
export function bestOrder(grid: (number | null)[][], locked?: Set<number>): number[];
export function spread(points: Point[]): Point[];                   // same-postcode pins nudged ~15 m apart, in order
```

- [ ] **Step 1: Failing tests:**
```ts
const lee = { lat: 51.4486, lng: 0.0106 }, eltham = { lat: 51.4504, lng: 0.0526 };
expect(straightKm(lee, eltham)).toBeCloseTo(2.92, 1);
expect(estimateMinutes(lee, eltham)).toBe(8);     // 2.92 × 1.4 / 32 × 60 = 7.7 → 8
expect(estimateMinutes(lee, lee)).toBe(3);
const g = [[null, 10, 2], [10, null, 9], [2, 9, null]];
expect(bestOrder(g)).toEqual([0, 2, 1]);
expect(routeLegs([0, 2, 1], g, false)).toEqual({ legs: [{ from: 0, to: 2, minutes: 2, estimated: false }, { from: 2, to: 1, minutes: 9, estimated: false }], total: 11, complete: true });
expect(routeLegs([0, 1], [[null, null], [null, null]], true).complete).toBe(false);
expect(spread([lee, lee])[0]).not.toEqual(spread([lee, lee])[1]);
```
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS. Step 5: commit `feat(SR3): route maths`.

### Task 2: Geo provider, caches and real travel times

**Files:**
- Modify: `src/providers/types.ts`, `src/providers/index.ts`, `src/config.ts` (env names only)
- Create: `src/providers/geo/live.ts`, `src/providers/geo/fake.ts`, `src/server/geo.ts`, `src/db/migrations/0027_geo_cache.sql` (next free number; check none is taken by SR2's `0026`), schema entries
- Test: `tests/server/geo.test.ts`, `tests/providers/geo-live.test.ts` (fake `fetch`)

**Interfaces:**
- Produces:
```ts
// providers/types.ts
export interface Geo {
  points(postcodes: string[]): Promise<Map<string, Point>>;          // unknown postcodes are simply missing
  outcodePoint(outcode: string): Promise<Point | null>;
  roadMinutes(points: Point[]): Promise<(number | null)[][] | null>; // null = no road data (fall back to estimate)
}
// Providers gains: geo: Geo
// server/geo.ts – caching layer used by everything else
export async function pointsFor(db: Db, p: Pick<Providers, 'geo'>, postcodes: string[]): Promise<Map<string, Point>>;
export async function minutesGrid(db: Db, p: Pick<Providers, 'geo'>, stops: { postcode: string; point: Point }[]): Promise<{ grid: (number | null)[][]; estimated: boolean }>;
```
- Tables (global caches, no engineer data, like `address_cache`): `geo_points(postcode text pk, lat double, lng double, fetched_at timestamptz)` and `drive_minutes(from_postcode text, to_postcode text, minutes int, fetched_at timestamptz, pk(from,to))`.
- The fake: fixed points for every demo postcode in `src/server/demo.ts` (look them up once on postcodes.io while building and paste them into `providers/geo/fake.ts`), outcode centroids for the `AREA_NAMES` in `providers/fake/geo.ts`, and `roadMinutes` = `estimateMinutes` × 1.15 (so the demo shows "real-looking" times without "about").
- `fakeTravelTime` stays for tests. A new `geoTravelTime(geo)` implements `TravelTime` from outcode points and the estimate (no ORS for these – they run on every enquiry). `createFakeProviders` uses `geoTravelTime` when `GEO=live`.

- [ ] Step 1: failing tests – `pointsFor` asks the provider only for postcodes missing from the cache, then caches them; `minutesGrid` uses cached legs younger than 90 days and calls `roadMinutes` once for the rest; when `roadMinutes` returns null, `estimated: true` with estimate values and nothing written to `drive_minutes`; the live provider sends **only postcodes** (assert the fake-`fetch` request bodies) and returns null on a 429; with the key unset, `roadMinutes` returns null without calling `fetch`.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS, and the full suite stays green. Step 5: commit `feat(SR3): geo provider with caches and real travel times`.

### Task 3: The day page (list first, map on top)

**Files:**
- Create: `src/app/(engineer)/inbox/jobs/day/[date]/page.tsx`, `src/components/inbox/round-map.tsx` (client), `src/server/round-day.ts`
- Modify: `src/lib/security-headers.ts` (+ its test), `package.json` (`maplibre-gl`), `src/app/(engineer)/inbox/jobs/page.tsx` (each day heading links to its day page: "Map & route ›")
- Test: `tests/server/round-day.test.ts`, `scripts/uat-journeys/round-map.cjs`

**Interfaces:**
- Consumes: `listJobs` (`src/server/jobs.ts`), `pointsFor`, `minutesGrid`, `routeLegs`, `spread`.
- Produces: `roundDay(db, p, eng, date: string, clock): Promise<{ date: string; title: string; base: { postcode: string; point: Point | null }; stops: { n: number; bookingId: string; name: string; address: string; postcode: string | null; time: string | null; point: Point | null; legMinutes: number | null; directionsUrl: string }[]; totalMinutes: number; estimated: boolean; complete: boolean }>`. `title` = "Tue 14 Jan · Lee & Eltham" (area names of the round days in SR1 settings matching this weekday, else the stops' area names).
- Page, phone first, top to bottom:
  1. Header with the title and "N visits · 38 min driving" (or "about 38 min").
  2. **Map** (about 45% of the screen): base pin ("Home") and numbered pins in visiting order, joined by a line. It fits all pins. Tapping a pin scrolls to that stop. Lazy-loaded with `next/dynamic` and `ssr: false`. If WebGL is missing, it shows nothing (no error text).
  3. **List:** "Home → 1 Mrs Patel · 9–11am · SE12 8AA" with "12 min drive" between rows. Each stop has a big **Directions** button and a Call button (existing E2 helpers).
  4. A footer line: "Times from OpenRouteService" or "Times are estimates". Map attribution sits on the map.

- [ ] Step 1: failing server tests for `roundDay` – order by booked time; a stop with no postcode gets `point: null` and `complete: false`; legs from base; title from the SR1 areas.
- [ ] Step 2: FAIL. Step 3: implement server, page and map. Add `maplibre-gl` and import its CSS only inside `round-map.tsx`.
- [ ] Step 4: security-headers test asserts the three CSP additions.
- [ ] Step 5: journey `RM1`: open Jobs → a demo round day → "Map & route" → the page shows numbered stops, a "min drive" between the first two, and a `canvas` inside `[data-testid=round-map]` (headless Chromium has WebGL via SwiftShader; if the canvas check is flaky, assert the list only and log). `RM2`: a stop's Directions link starts with `https://www.google.com/maps/dir/?api=1&destination=` (or E2's format).
- [ ] Step 6: unit tests and demo journeys PASS. Commit `feat(SR3): round day page with map and driving times`.

### Task 4: "Tidy this day's order"

**Files:**
- Modify: `src/server/round-day.ts`, the day page
- Test: `tests/server/round-day.test.ts`

**Interfaces:**
- Produces: `tidyOrder(db, p, eng, date, clock): Promise<{ moved: number; savedMinutes: number }>`.

- [ ] Step 1: failing tests – only **pencilled visits not yet offered** (no `cert_reminders` row with status `sent`/`offered`/`choosing`, and not `booked`) move. Booked or offered visits are locked (`bestOrder` `locked`) and keep their times. The free times are handed out in the new order from `rounds.start`. The button only shows when the saving is **10 min or more** (Assumed).
- [ ] Step 2: FAIL. Step 3: implement. The button reads "Tidy the order – saves 14 min". Step 4: PASS. Step 5: commit `feat(SR3): tidy a day's order`.

### Task 5: Coming round days on the Jobs tab, and the map on Service days

**Files:**
- Modify: `src/app/(engineer)/inbox/jobs/page.tsx`, `src/app/(engineer)/inbox/settings/rounds/page.tsx`, `src/server/rounds.ts`
- Test: `tests/server/rounds.test.ts`, journey `RM3`

**Interfaces:**
- Produces: `comingRoundDays(db, p, eng, clock, weeks = 4): Promise<{ date: string; title: string; booked: number; pencilled: number; perDay: number; totalMinutes: number | null }[]>` and `customerPins(db, p, eng): Promise<{ point: Point; outcode: string; day: number | null }[]>` (one pin per saved property or record postcode, coloured by that area's round day).

- [ ] Step 1: failing tests – four weeks of round days from SR1 settings, skipping bank holidays and away days, with counts ("5 of 7"); `customerPins` returns no names.
- [ ] Step 2: FAIL. Step 3: implement. On the Jobs tab add a "Your rounds" section above "This week" (flag on, rounds set): one row per day, "Tue 14 Jan · Lee & Eltham · 5 of 7 · 38 min", linking to the day page. On Service days, add a small map above the area list: pins coloured by day (Mon–Fri use 5 distinct colours from `DESIGN.md`; no day = grey), with a colour key.
- [ ] Step 4: PASS, journeys `RM3` (Your rounds row links to its day page). Step 5: commit `feat(SR3): your rounds list and customer map`.

### Task 6: "Fill this day" (needs SR2 merged)

**Files:**
- Modify: `src/server/round-day.ts`, `src/server/round-offers.ts` (SR2), the day page
- Test: `tests/server/round-day.test.ts`, journey `RM4`

**Interfaces:**
- Consumes: `visitWindow` (SR1), `sendRoundOffers` internals (SR2): add `offerVisitNow(db, p, eng, bookingId, clock)`.
- Produces: `fillCandidates(db, p, eng, date, clock): Promise<{ documentId: string; name: string; address: string; outcode: string; dueDate: string; minutesFromNearestStop: number | null }[]>` and `fillDay(db, p, eng, date, documentIds: string[], clock): Promise<number>`.

- [ ] Step 1: failing tests – candidates are records whose `visitWindow` contains `date`, whose outcode is one of that weekday's round areas, and who have no booked visit and no offer out. Nearest first (by `minutesFromNearestStop`), at most the gaps (`perDay − visits`). `fillDay` moves or creates each pencilled visit on `date` at the next free time and sends the SR2 offer now. A landlord's several properties count as one text (SR2 grouping).
- [ ] Step 2: FAIL. Step 3: implement. On the day page, when the day has gaps: "2 gaps – 5 customers nearby are due" opens a tick list (all ticked up to the gap count) and "Offer these 2 the day" sends.
- [ ] Step 4: PASS, journey `RM4` with the simulator (offer text lands for the ticked customer). Step 5: commit `feat(SR3): fill this day`.
