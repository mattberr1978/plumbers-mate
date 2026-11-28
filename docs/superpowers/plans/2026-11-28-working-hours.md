# Working Hours and Availability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gary can set his weekly hours, override today with "free" or "busy", and go away until a date. Ring-through, customer promises, snooze and the summary text all follow these settings.

**Architecture:** Pure rules live in `src/domain/availability.ts`, which replaces the hour logic in `time.ts`. A small settings service validates and saves changes, and pages in the inbox edit them. Settings stay in `engineers.settings` jsonb; migration `0004` back-fills the new keys.

**Tech Stack:** Existing (Next.js 15, Drizzle/PGlite, Zod, Vitest, Playwright).

**Spec:** `docs/superpowers/specs/2026-11-28-working-hours-design.md`

## Global Constraints
- All rules use **Europe/London** time.
- Times are `HH:mm` in 30-minute steps. There is at most one window per day, and `from < to`.
- Ring seconds must be between 10 and 40. Overrides expire at the next London midnight.
- Customer wording is exactly as in the spec:
  - "later today"
  - "after {start} today"
  - "tomorrow after {start}"
  - "on {Weekday} after {start}"
  - "on {Weekday d Month} after {start} (away until then)"
  - "as soon as possible"
- When away, the menu says: "{first} is away until {Weekday d Month}."

## Review Focus
1. Away until a date that falls on a day with no hours (e.g. a Sunday). The promise should name the first day *with hours* on or after that date. Tested in Task 1.
2. An override set at 23:50 that's still active after midnight. It must have expired at 00:00 London time, including across the clocks change. Tested in Task 1.
3. A week with no hours at all. The promise must be "as soon as possible", ring-through must be off, and snooze must not crash. Tested in Task 1.
4. Old engineers saved before migration `0004` (keys missing). Everything must still work. Tested in Task 2.
5. Invalid input from the settings form ("to" before "from", "25:00", away date in the past, ring 5s). It must be rejected with a message and nothing saved. Tested in Task 3.

---

### Task 1: Availability rules (pure)

**Files:**
- Create: `src/domain/availability.ts`
- Modify: `src/domain/types.ts` (new settings fields); `src/domain/time.ts` (`ackPhrase`, `nextWorkdayAt` and `isWithinAnsweringHours` delegate to availability; `isDigestDue` uses days with hours)
- Test: `tests/domain/availability.test.ts`; update `tests/domain/rules.test.ts` for the 15:01 → "later today" change

**Interfaces:**
- Produces:
  - `EngineerSettings` adds:
    - `ringThrough: boolean`
    - `override: { mode: 'free' | 'busy'; until: string } | null`
    - `away: { until: string /* YYYY-MM-DD */ } | null`
  - `DEFAULT_SETTINGS` adds `ringThrough: true, override: null, away: null`.
  - `windowFor(day: number, s): { from: string; to: string } | null`
  - `callStatus(now: Date, s): { ringThrough: boolean; reason: 'away' | 'busy' | 'free' | 'hours' | 'outside' | 'off'; window: { from: string; to: string } | null }`
  - `promise(now: Date, s): string`. This becomes the body of `ackPhrase`.
  - `nextAnswerStart(now: Date, s): Date | null`
  - `isAway(now, s): boolean`, `awayLabel(s): string | null` (e.g. "Monday 8 December")
  - `usualStart(s): string | null`
  - `endOfLondonDay(now: Date): Date`

- [ ] **Step 1: Write failing tests.** Use Mon–Fri 15:00–19:00 defaults, with Wed = 2026-12-02 (GMT).
  - **Promises:**
    - 14:59 → `after 3pm today`
    - 15:30 → `later today`
    - 19:30 → `tomorrow after 3pm`
    - Fri 19:30 → `on Monday after 3pm`
    - Sat → `on Monday after 3pm`
  - **Per-day start:** Tue set to 16:00–20:00, so Mon 20:00 → `tomorrow after 4pm`.
  - **Away:**
    - `{until:'2026-12-08'}` at Wed 10:00 → `on Tuesday 8 December after 3pm (away until then)`.
    - Away until Sun 2026-12-06 → `on Monday 7 December after 3pm (away until then)`.
    - After the away date has passed, it is ignored.
  - **No hours:** all days off → `as soon as possible`, `callStatus().ringThrough` false, `nextAnswerStart` null.
  - **callStatus:**
    - Wed 16:00 → `{ringThrough:true, reason:'hours'}`.
    - Wed 10:00 → `outside`.
    - Busy override until end of day at 16:00 → `busy`/false.
    - Free override at 10:00 → `free`/true.
    - Override with `until` passed → treated as none.
    - `ringThrough:false` at 16:00 → `off`.
    - Away → `away`.
  - **endOfLondonDay:**
    - `2026-03-28T23:50:00Z` (GMT) → `2026-03-29T00:00:00Z`.
    - `2026-07-01T22:50:00Z` (23:50 BST) → `2026-07-01T23:00:00Z`.
  - **nextAnswerStart:**
    - Fri 16:00 → Mon 15:00.
    - Away until Tue 8 Dec → Tue 8 Dec 15:00.
  - **usualStart:** default → `15:00`; Mon–Thu 15:00 with Fri 13:00 → `15:00`.
- [ ] **Step 2: Run.** `npx vitest run tests/domain`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** `answeringHours` stays a list of `{days, from, to}`. `windowFor` takes the first window containing the day. Use `date-fns-tz` `fromZonedTime` for London-local instants. Remove the separate `callbackFrom`/`workdays` logic from `ackPhrase`, `nextWorkdayAt` and `isDigestDue` (days with a window are workdays).
- [ ] **Step 4: Run all tests.** `npx vitest run`. Expected: PASS after updating the one changed expectation in `rules.test.ts` (Wed 15:01 → `later today`).
- [ ] **Step 5: Commit** `feat: availability rules — weekly hours, free/busy override, away`.

### Task 2: Use the rules in calls, texts, snooze, summary and website; back-fill settings

**Files:**
- Create: `src/db/migrations/0004_availability.sql`
- Modify: `src/server/voice.ts` (incoming uses `callStatus`; menu says the away line); `src/server/inbox.ts` (snooze uses `nextAnswerStart`, falling back to +24h); `src/app/site/[slug]/page.tsx` (uses `usualStart`); `src/db/seed.ts`
- Test: `tests/server/voice.test.ts` and `tests/server/inbox.test.ts` additions; `tests/db/migration-0004.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: none new.

- [ ] **Step 1: Write failing tests.**
  - With a busy override, an incoming call at Wed 16:00 → TwiML has no `<Dial` and contains the menu.
  - With a free override, at Wed 10:00 → `<Dial`.
  - Away until 2026-12-08 → the menu contains "Gary is away until Tuesday 8 December." and not "is on a job".
  - Snooze when there are no hours at all → `snoozed_until` is +24h.
  - **Migration:** an engineer row inserted with settings missing `ringThrough`/`override`/`away`, then `0004` is applied → the row has `ringThrough:true, override:null, away:null` and its old keys are unchanged. The test runs the SQL file against a raw insert.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The migration is `UPDATE engineers SET settings = '{"ringThrough":true,"override":null,"away":null}'::jsonb || settings;`.
- [ ] **Step 4: Run all tests and the e2e suite.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: calls, texts, snooze and site follow availability settings`.

### Task 3: Settings service

**Files:**
- Create: `src/server/settings.ts`
- Test: `tests/server/settings.test.ts`

**Interfaces:**
- Produces:
  - `HoursFormSchema` (Zod):
    - `days`: 7 entries (index 0=Sun) of `{on: boolean, from: HH:mm, to: HH:mm}`
    - `ringThrough: boolean`
    - `ringSeconds: 10..40`
    - `digestTime: HH:mm`
    - `urgentAlert: boolean`
    - Times must be on 30-minute steps (`/^([01]\d|2[0-3]):(00|30)$/`), and `from < to` for days that are on.
  - `saveHours(db, engId, input: unknown): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }>`. It rebuilds `answeringHours` (merging days with identical times into one window), `workdays` (days on) and `callbackFrom` (`usualStart`, or keeps the old value if there are no days).
  - `setOverride(db, engId, mode: 'free' | 'busy' | 'normal', clock): Promise<void>`. free/busy last until `endOfLondonDay(now)`; normal clears it.
  - `setAway(db, engId, until: string | null, clock): Promise<{ ok: boolean; error?: string }>`. The date must be after today (London).
  - `hoursFormFrom(s: EngineerSettings)`: the form values for the page.

- [ ] **Step 1: Write failing tests.**
  - **Save and read back:** Mon–Fri 15:00–19:00 plus Sat 09:00–13:00 → `answeringHours` has 2 windows, `workdays` is [1..6], and `callStatus` on Sat 10:00 is `hours`.
  - **Bad input is rejected and nothing is saved:**
    - `to` ≤ `from` → error on `days.3`
    - `25:00` → error
    - `ringSeconds:5` → error
  - **Override:** busy set at Wed 23:50 → status is `busy` at 23:55 and `outside` at Thu 10:00 (expired).
  - **Away:**
    - Today or past → error "Pick a date after today".
    - `null` clears it.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: settings service for hours, override and away`.

### Task 4: Inbox status bar and settings page

**Files:**
- Create:
  - `src/app/(engineer)/inbox/settings/page.tsx`
  - `src/app/(engineer)/inbox/settings/form.tsx` (client)
  - `src/app/(engineer)/inbox/settings/actions.ts`
  - `src/components/inbox/status-bar.tsx`
- Modify: `src/app/(engineer)/inbox/page.tsx` (status bar plus a ⚙ link to settings)
- Test: `tests/server/status-label.test.ts` for `statusLabel(now, s): { text: string; tone: 'ringing' | 'answerphone' | 'away' }`

**Interfaces:**
- Consumes: Tasks 1 and 3.
- Produces: `statusLabel` in `src/domain/availability.ts`. Its text values:
  - "Calls ring you until 7pm"
  - "Answerphone on – calls ring you from 3pm"
  - "Answerphone on all day (busy)"
  - "Calls ring you all day (free)"
  - "Away until Tue 8 Dec"
  - "Ring-through is off"

- [ ] **Step 1: Write failing tests** for `statusLabel`, covering each case above at fixed times.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `statusLabel`, the status bar and the settings form.
  - **Status bar:** buttons **Free now / Busy / Normal** (normal only shown while an override is on), plus **End away** when away.
  - **Settings page:**
    - 7 day rows, each with a switch and two 30-minute selects.
    - A ring-through switch and a seconds select (10–40, step 5).
    - Summary time and urgent alert.
    - An away date input with Save / Clear.
    - Errors shown per field; tap targets at least 48px; styled to match the inbox.
- [ ] **Step 4: Run tests.** Then check manually with a Playwright script at 390px:
  - Set busy → the label changes → a simulator call at a time within hours goes to the menu.
  - Set away → a simulator voicemail text says "(away until then)".
  - Save Saturday hours → a Saturday 10:00 simulator call rings Gary.
- [ ] **Step 5: Commit** `feat: inbox call status bar and working hours settings`.

### Task 5: Simulator shows status; docs and UAT

**Files:**
- Modify: `src/app/admin/sim/page.tsx` + `simulator.tsx` (show `statusLabel` for the selected engineer at the pretend time); `README.md`; `scripts/uat.cjs` (add journeys H1 busy, H2 free, H3 away, H4 Saturday hours)
- Test: run the UAT locally.

- [ ] **Step 1: Implement.** The simulator shows "Gary's calls: …" beside the engineer picker, refreshed after each action.
- [ ] **Step 2: Run** `npx vitest run`, `npx playwright test`, and `node scripts/uat.cjs` against a fresh demo. Expected: all pass.
- [ ] **Step 3: Commit** `feat: simulator shows call status; UAT covers working hours`.
