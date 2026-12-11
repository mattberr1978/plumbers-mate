# U3 · Simplify – quick wins Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the small things that make the app feel fiddly to an engineer who doesn't love tech – no new features.

**Architecture:** Copy and layout changes in existing pages, plus one pure helper for the job title. No schema change, no flag (these are fixes).

**Tech Stack:** Next.js 15 / React 19 / TypeScript / Tailwind v4, Vitest, Playwright journeys in `scripts/uat-journeys/`.

**Spec:** Project doc `plan/simplify-and-service-rounds.md`, Part 1, rows 2, 3 (phone number only), 6 (only the words listed here), 7, 8.

## Global Constraints

- Plain words, UK English, no jargon. Keep every existing test id (`data-testid`) unless a task says otherwise.
- Every page must still work with every feature flag off.
- Journeys that click text you change must be updated in the same task.

## Review Focus

1. A voicemail whose simulated text is **different** from the transcript still shows both.
2. A real (audio) voicemail still shows the audio player and the transcript.
3. A withheld caller with no name and no postcode → "Withheld number", never "Caller in null".
4. The inbox with **missed calls this week** still shows the This week card; only the "nothing yet" version goes.
5. With the `paperwork` or `bookIt` flags off, the header "+ New job" link still goes to a page that works.

---

### Task 1: Job page – say it once, name the problem

**Files:**
- Modify: `src/app/(engineer)/inbox/[id]/page.tsx` (MoreDetails ~line 78; `who` ~line 158)
- Modify: `src/domain/jobs.ts` (labels)
- Create: `src/domain/job-title.ts`
- Test: `tests/domain/job-title.test.ts`, `scripts/uat-journeys/layout.cjs` (add checks)

**Interfaces:**
- Produces: `callerTitle(e: { customerName: string | null; phoneKind: PhoneKind; outcode: string | null; postcode: string | null }): string` and `problemTitle(e: { jobType: JobType; flags: Flag[] }): string`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(callerTitle({ customerName: 'Sue Marsh', phoneKind: 'mobile', outcode: 'SE13', postcode: null })).toBe('Sue Marsh');
expect(callerTitle({ customerName: null, phoneKind: 'mobile', outcode: 'SE13', postcode: 'SE13 5HZ' })).toBe('Caller in SE13');
expect(callerTitle({ customerName: null, phoneKind: 'mobile', outcode: null, postcode: null })).toBe('No name given');
expect(callerTitle({ customerName: null, phoneKind: 'withheld', outcode: null, postcode: null })).toBe('Withheld number');
expect(problemTitle({ jobType: 'other', flags: ['gas_smell'] })).toBe('Gas smell');
expect(problemTitle({ jobType: 'no_heat', flags: [] })).toBe('No heating or hot water');
expect(problemTitle({ jobType: 'other', flags: [] })).toBe('Other job');
```
(Use the flag value the codebase already uses for a gas smell – grep `Gas smell` in `src/domain`.)

- [ ] **Step 2: Run** `npx vitest run tests/domain/job-title.test.ts` – Expected: FAIL (module not found).
- [ ] **Step 3: Implement** both functions in `src/domain/job-title.ts`. Use them for the job page's small heading (the job type line above the name) and the `who` headline. In `src/domain/jobs.ts` change `other: 'Anything else'` to `'Other job'`.
- [ ] **Step 4: In `MoreDetails`, hide the "Voicemail (simulated)" box when `simulatedRecording.trim() === e.transcript?.trim()`.** The audio player is unchanged.
- [ ] **Step 5: Journey checks in `layout.cjs`:** `UX1` the gas-smell demo job shows "Gas smell" as its heading and its words appear once (`(await main.innerText()).split('smell gas in the kitchen').length === 2`).
- [ ] **Step 6: Run** `npx vitest run` and `npx tsc --noEmit` – Expected: PASS.
- [ ] **Step 7: Commit** `fix(U3): job page says the problem and the words once`

### Task 2: Inbox – calmer top, New job in the header, one answerphone switch

**Files:**
- Modify: `src/app/(engineer)/inbox/page.tsx` (WeekCard ~line 58, floating + ~line 117)
- Modify: `src/app/(engineer)/inbox/more/page.tsx` (~line 52)
- Modify: the journeys that click the floating + (grep `scripts/uat-journeys` for the + button's label)

- [ ] **Step 1:** WeekCard returns `null` when `week.missed === 0`.
- [ ] **Step 2:** Remove the floating + button. Add "+ New job" to the Inbox header, using the same link and style as the Jobs page header (`/inbox/jobs/new?from=inbox`).
- [ ] **Step 3:** In More, the hours row reads `title="Working hours" sub={hours}` – the "Calls ring you:" prefix goes. The switch stays only on the Inbox header.
- [ ] **Step 4:** Update journeys and add `UX2`: the inbox has no `week-card` on a fresh demo with no missed calls, and the header has a "+ New job" link.
- [ ] **Step 5: Run** the unit tests, then the demo journeys on a production build (see `.github/workflows/ci.yml`) – Expected: all pass.
- [ ] **Step 6: Commit** `fix(U3): calmer inbox top, New job in the header`

### Task 3: Phone numbers people can read

**Files:**
- Modify: `src/app/(engineer)/inbox/[id]/book/page.tsx` (`who`), and any other header that prints `customerPhone` raw (grep `customerPhone ??` under `src/app/(engineer)`)

- [ ] **Step 1:** Use `formatPhone()` from `src/domain/customer.ts` wherever a raw stored phone is shown as a name. The Book it header shows `07700 900604`, not `+447700900604`.
- [ ] **Step 2:** Journey check `UX3`: Book it for a no-name caller – the header text doesn't match `/\+44/`.
- [ ] **Step 3:** Commit `fix(U3): show phone numbers as people write them`
