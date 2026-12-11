# SR1 · Service days (rounds) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gary says which areas he services on which days. Next year's visit (B4 pencil) lands on the right round day, up to 7 a day, landlords' properties together.

**Architecture:** A new `rounds` block in engineer settings. A pure planner in `src/domain/rounds.ts` picks the day and time. `pencilInNextVisit` (B4, `src/server/rebook.ts`) asks the planner first and falls back to today's 51-week rule when there's no round for that area. A settings page "Your service days" lists Gary's areas from his records and customers.

**Tech Stack:** Next.js 15 / React 19 / TypeScript / Tailwind v4, Drizzle + PGlite, Vitest, Playwright journeys.

**Spec:** Project doc `plan/simplify-and-service-rounds.md`, Part 2 (Service rounds), with Gary's answers (11 Dec 2026): he tries to work in rounds but it's manual; **about 7 services a day**; customers are happy being **offered a day and a time slot**; he does **landlord checks in batches**.

## Global Constraints

- Feature flag `serviceRounds` (demo: true, live: false), added in `src/domain/features.ts`. Off, or no rounds set → B4 behaves exactly as today.
- An area is a postcode district (outcode), e.g. `SE12`. A round day is a weekday 1–5 (Sat 6 only if it's in `workdays`).
- Defaults (Assumed, editable on the page): `perDay` **7**, `start` **'09:00'**, each visit **60 min** (the service length in `src/domain/new-job.ts`), back to back.
- Gas safety records: the visit may be **up to 2 months before the due date** (Gas Safety (Installation and Use) Regs, 2018 change: the expiry date is kept), and **never after** it. Boiler service records: up to **4 weeks** either side of 51 weeks (Assumed).
- Never a weekend, bank holiday (`BANK_HOLIDAYS` in `src/domain/rebook.ts`) or a day Gary is away.
- Landlord batch: records whose customer phone is the same number are one landlord. Their visits due within 2 months of each other go on the **same day, back to back**.
- No personal data in code, tests or fixtures beyond the fictional demo names already used.

## Review Focus

1. **An area with two round days** (e.g. SE12 on Tue and Thu) → the latest allowed day of either.
2. **All allowed round days full (7 booked)** → falls back to the B4 51-week date; it is never silently dropped.
3. **Landlord with 3 properties in different areas** → one day (the round day of the area most of them are in), back to back.
4. **Postcode missing or unreadable** on the record → B4's old rule, no crash.
5. **Gary removes an area's day after visits were pencilled** → existing pencilled visits stay; only new pencils use the new setup.

---

### Task 1: Settings shape and the flag

**Files:**
- Modify: `src/domain/types.ts` (EngineerSettings), `src/domain/features.ts`
- Test: `tests/server/features.test.ts` (flag listed, demo on / live off)

**Interfaces:**
- Produces:
```ts
export interface RoundsSettings { areas: { outcode: string; days: number[] }[]; perDay: number; start: string }
// EngineerSettings gains: rounds?: RoundsSettings
export const DEFAULT_ROUNDS: RoundsSettings = { areas: [], perDay: 7, start: '09:00' };
```

- [ ] Step 1: failing test – `serviceRounds` exists with `demo: true, live: false` and a plain-English description.
- [ ] Step 2: run, see FAIL. Step 3: add the type, default and flag. Step 4: run, PASS. Step 5: commit `feat(SR1): rounds settings and flag`.

### Task 2: The planner (pure)

**Files:**
- Create: `src/domain/rounds.ts`
- Test: `tests/domain/rounds.test.ts`

**Interfaces:**
- Consumes: `addDays`, `isWorkingDay`, `REBOOK_WEEKS`, `BANK_HOLIDAYS` from `src/domain/rebook.ts`.
- Produces:
```ts
export type RecordKind = 'gas_safety_record' | 'service_record';
export interface Taken { date: string; time: string; minutes: number }
/** The window the next visit must fall in. */
export function visitWindow(kind: RecordKind, checkDate: string, dueBy: string | null): { earliest: string; latest: string };
/** Round days for this outcode inside the window, latest first, skipping away days and non-working days. */
export function roundDays(r: RoundsSettings, outcode: string, win: { earliest: string; latest: string }, workdays: number[], away: string | null): string[];
/** The first free start time on that day ('09:00', '10:00' …) or null when it already has perDay visits. */
export function nextFreeTime(r: RoundsSettings, date: string, taken: Taken[], minutes?: number): string | null;
/** The day and time to pencil, or null to use B4's old rule. */
export function planVisit(r: RoundsSettings, input: { kind: RecordKind; checkDate: string; dueBy: string | null; outcode: string | null; workdays: number[]; away: string | null; taken: Taken[]; sameLandlord?: { date: string }[] }): { date: string; time: string } | null;
export function outcodeOf(postcodeOrAddress: string): string | null; // last full UK postcode in the text → its outward part
```

- [ ] **Step 1: Write the failing tests** (dates from 2026–2027; SE12 on Tuesday):
```ts
const r = { areas: [{ outcode: 'SE12', days: [2] }], perDay: 7, start: '09:00' };
// GSR checked Thu 14 Jan 2027, due 14 Jan 2028: window 14 Nov 2027 – 14 Jan 2028; latest Tue is 11 Jan 2028
expect(visitWindow('gas_safety_record', '2027-01-14', '2028-01-14')).toEqual({ earliest: '2027-11-14', latest: '2028-01-14' });
expect(planVisit(r, { kind: 'gas_safety_record', checkDate: '2027-01-14', dueBy: '2028-01-14', outcode: 'SE12', workdays: [1,2,3,4,5], away: null, taken: [] })).toEqual({ date: '2028-01-11', time: '09:00' });
// service record: 51 weeks ± 4 weeks
expect(visitWindow('service_record', '2027-01-14', null)).toEqual({ earliest: '2027-12-09', latest: '2028-02-03' });
// day with 7 taken → the Tuesday before
const full = Array.from({ length: 7 }, (_, i) => ({ date: '2028-01-11', time: `${String(9 + i).padStart(2, '0')}:00`, minutes: 60 }));
expect(planVisit(r, { kind: 'gas_safety_record', checkDate: '2027-01-14', dueBy: '2028-01-14', outcode: 'SE12', workdays: [1,2,3,4,5], away: null, taken: full })?.date).toBe('2028-01-04');
// 3 taken from 9 → 12:00
expect(nextFreeTime(r, '2028-01-11', full.slice(0, 3))).toBe('12:00');
// area with no round, unknown postcode → null
expect(planVisit(r, { kind: 'service_record', checkDate: '2027-01-14', dueBy: null, outcode: 'SE9', workdays: [1,2,3,4,5], away: null, taken: [] })).toBeNull();
expect(outcodeOf('4 Elm Road, Lee, SE12 9XX')).toBe('SE12');
expect(outcodeOf('Flat 2, no postcode')).toBeNull();
// landlord already pencilled on 4 Jan 2028 (inside this window) → same day, next free time
expect(planVisit(r, { kind: 'gas_safety_record', checkDate: '2027-01-20', dueBy: '2028-01-20', outcode: 'SE9', workdays: [1,2,3,4,5], away: null, taken: [{ date: '2028-01-04', time: '09:00', minutes: 60 }], sameLandlord: [{ date: '2028-01-04' }] })).toEqual({ date: '2028-01-04', time: '10:00' });
```
- [ ] Step 2: run, FAIL. Step 3: implement. Rule order in `planVisit`: (1) a `sameLandlord` date inside the window with a free time; (2) the latest round day with a free time; (3) null. Step 4: run, PASS. Step 5: commit `feat(SR1): round planner`.

### Task 3: Pencil onto the round (server)

**Files:**
- Modify: `src/server/rebook.ts` (`pencilInNextVisit`)
- Test: `tests/server/rebook.test.ts` (new `describe('rounds')`)

**Interfaces:**
- Consumes: `planVisit`, `outcodeOf` (Task 2); `rebookOn` (existing).
- `pencilInNextVisit` signature is unchanged.

- [ ] **Step 1: Failing tests:** (a) with `serviceRounds` on and SE12 on Tuesday, sending a GSR for an SE12 address pencils the latest Tuesday in the window at 09:00; (b) a second SE12 record pencils the same Tuesday at 10:00; (c) two records with the same landlord phone, one SE12 and one SE9 (no round) → both on the same day; (d) flag off → exactly today's B4 date (keep the existing B4 tests green, untouched).
- [ ] Step 2: run, FAIL. Step 3: in `pencilInNextVisit`, when `isFeatureOn(eng, 'serviceRounds')` and `eng.settings.rounds?.areas.length`: load pencilled/booked visits in the window as `Taken`, and same-phone pencilled visits as `sameLandlord`. Call `planVisit`; when null, run the old code. Step 4: run all of `tests/server`, PASS. Step 5: commit `feat(SR1): next visit lands on the round day`.

### Task 4: "Your service days" page

**Files:**
- Create: `src/app/(engineer)/inbox/settings/rounds/page.tsx`, `src/app/(engineer)/inbox/settings/rounds/actions.ts`
- Create: `src/server/rounds.ts` (`areaCounts`, `saveRounds`)
- Modify: `src/app/(engineer)/inbox/more/page.tsx` (a "Service days" row when the flag is on)
- Test: `tests/server/rounds.test.ts`, `scripts/uat-journeys/service-days.cjs`

**Interfaces:**
- Produces: `areaCounts(db, eng): Promise<{ outcode: string; areaName: string | null; count: number; suggestedDay: number | null }[]>`. Count = sent records plus saved properties per outcode, most first. `suggestedDay` = the weekday most of that area's past record check dates fall on, if it covers at least half of them. `saveRounds(db, eng, input: RoundsSettings)` validates: outcodes match `/^[A-Z]{1,2}\d[A-Z\d]?$/`, days in 1–6, perDay 1–12, start 'HH:00' 07–12.
- Page (one screen, phone first): heading "Your service days", a line "Pick the day you're usually in each area. We'll offer customers that day." One row per area: "Lee · SE12 · 14 a year", then Mon–Fri chips (tap toggles; Sat only if a workday). Prefilled with the `suggestedDay`, marked "usually". Below: "Services a day" stepper (default 7) and "Start at" (8am / 9am / 10am). Save button.

- [ ] Step 1: failing server tests for `areaCounts` (demo-style fixtures: 3 SE12 records on Tuesdays → suggestedDay 2) and `saveRounds` (rejects `perDay: 0`, `'SE12 9XX'`).
- [ ] Step 2: FAIL. Step 3: implement server functions and the page (patterns: copy layout and chips from `inbox/jobs/new/page.tsx`). Step 4: PASS.
- [ ] Step 5: journey `SD1`: open More → Service days, tick Tue for SE12, Save, reload → Tue still ticked.
- [ ] Step 6: demo seed (`src/server/demo.ts`): give Gary Gas rounds SE12 → Tue, SE9 → Tue, SE13 → Thu, SE6 → Thu, SE3 → Wed, so the demo shows them.
- [ ] Step 7: run unit tests and demo journeys, all PASS. Commit `feat(SR1): Your service days page`.
