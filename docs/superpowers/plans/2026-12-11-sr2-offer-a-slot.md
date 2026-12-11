# SR2 · Offer the round slot by text Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** About 5 weeks before a pencilled round visit, the customer is offered that day and a 2-hour window by text. YES books it, OTHER gets two more choices, no reply gets one nudge and then lands on Gary's "Not answered" list. A landlord gets one text for all their properties.

**Architecture:** Extends the existing reminder cron (`runCertReminders` in `src/server/reminders.ts`) and the reply routing in `src/server/sms.ts`. With `serviceRounds` on, the text for a pencilled round visit becomes the offer text, and replies gain OTHER, 1 and 2. A new migration adds columns to `cert_reminders` for nudges, choices and landlord groups. The Jobs tab "Due soon" list gains a "Not answered" section.

**Tech Stack:** Next.js 15 / TypeScript, Drizzle + PGlite (RLS via `withTenant`), Vitest, Playwright journeys with the phone simulator.

**Spec:** Project doc `plan/simplify-and-service-rounds.md`, Part 2, "How it works for the customer", plus Gary's answers (11 Dec 2026): customers are happy being offered a day and a time slot; landlord checks go in batches. **Needs:** SR1 merged.

## Global Constraints

- Flag `serviceRounds` (from SR1). Off → reminders behave exactly as today (R4/B4 tests untouched and green).
- **Timing (Assumed):** the offer goes **35 days** before the pencilled date. The nudge goes **4 days** after with no reply. After **4 more days** with no reply → "Not answered".
- **One offer + one nudge per visit.** Never to opted-out or non-mobile numbers. Texts go out 9am–7pm only (the existing cron window).
- **Window wording:** the pencilled `exactTime` to +2 hours, e.g. 09:00 → "9–11am", 12:00 → "12–2pm".
- **Landlord batch:** pencilled visits with the same customer phone on the same day = **one** text listing the addresses (first line only, max 4 then "and N more"). YES books all of them.
- **CP12 line** (gas safety records only): "Your certificates keep their current expiry dates."
- Never book without a YES or a 1/2 reply. OTHER never cancels the pencilled visit until a new choice is made.
- New migration: next free number with a descriptive name (`0026_round_offers.sql`). Add RLS like the table's existing policy. Never edit old migrations.

## Review Focus

1. **YES from a landlord with 3 pencilled visits that day** → all 3 booked, one confirmation text listing them.
2. **Reply "1" with no OTHER sent earlier** → treated as an ordinary message (new enquiry as today), not a booking.
3. **OTHER when no other round day has a free slot in the window** → "Gary will ring you to sort a day" and an inbox job. No crash.
4. **A customer with two different reminders open** (e.g. a service and a landlord check on different numbers vs the same number) → a reply matches the newest open offer for that number only.
5. **Cron run twice in the same minute** → one offer and one nudge only (claim before send, as now).

---

### Task 1: Migration and the offer words (pure)

**Files:**
- Create: `src/db/migrations/0026_round_offers.sql`, and update `src/db/schema.ts` `certReminders`
- Create: `src/domain/round-offer.ts`
- Test: `tests/domain/round-offer.test.ts`

**Interfaces:**
- Schema adds to `cert_reminders`: `nudged_at timestamptz null`, `choices jsonb not null default '[]'` (`{ date: string; time: string }[]`), `group_key text null` (landlord phone + date), status gains `'offered' | 'choosing' | 'unanswered'`.
- Produces:
```ts
export const OFFER_DAYS = 35, NUDGE_AFTER_DAYS = 4, UNANSWERED_AFTER_DAYS = 4;
export function windowWords(time: string): string;              // '09:00' → '9–11am', '12:00' → '12–2pm', '11:00' → '11am–1pm'
export function offerText(o: { business: string; first: string; area: string; date: string; time: string; addresses: string[]; gasSafety: boolean }): string;
export function nudgeText(o: { business: string; first: string; date: string; time: string }): string;
export function choicesText(o: { business: string; first: string; choices: { date: string; time: string }[] }): string; // empty → "Gary will ring you to sort a day."
export function isOther(body: string): boolean;                  // first word OTHER / CHANGE (CHANGE kept for B4)
export function choiceNumber(body: string): 1 | 2 | null;        // "1", "1.", "option 2" → number; anything else null
```

- [ ] **Step 1: Failing tests** with exact copy:
```ts
expect(windowWords('09:00')).toBe('9–11am');
expect(windowWords('11:00')).toBe('11am–1pm');
expect(windowWords('12:00')).toBe('12–2pm');
expect(offerText({ business: 'Gary Gas', first: 'Gary', area: 'Lee', date: '2028-01-11', time: '09:00', addresses: ['12 Burnt Ash Hill'], gasSafety: false }))
  .toBe("Gary Gas: your boiler service is due. Gary's in Lee on Tue 11 Jan – can he come 9–11am? Reply YES to book, or OTHER for a different day.");
expect(offerText({ business: 'Gary Gas', first: 'Gary', area: 'Lee', date: '2028-01-11', time: '09:00', addresses: ['1 A Rd', '2 B Rd', '3 C Rd'], gasSafety: true }))
  .toBe("Gary Gas: the gas safety checks at 1 A Rd, 2 B Rd and 3 C Rd are due. Gary can do them all on Tue 11 Jan from 9am. Your certificates keep their current expiry dates. Reply YES to book, or OTHER for a different day.");
expect(choicesText({ business: 'Gary Gas', first: 'Gary', choices: [{ date: '2028-01-18', time: '11:00' }, { date: '2027-12-28', time: '09:00' }] }))
  .toBe('Gary Gas: Gary can do 1) Tue 18 Jan 11am–1pm or 2) Tue 28 Dec 9–11am. Reply 1 or 2, or CALL and Gary will ring you.');
expect(isOther('other please')).toBe(true); expect(isOther('Change')).toBe(true); expect(isOther('otherwise yes')).toBe(false);
expect(choiceNumber('2')).toBe(2); expect(choiceNumber('option 1')).toBe(1); expect(choiceNumber('12 Elm Rd')).toBeNull();
```
(Area = the outcode's area name from the travel/postcode data if known, else the outcode.)
- [ ] Step 2: FAIL. Step 3: implement and write the migration. Step 4: `npx vitest run` PASS (the migration test in `tests/server` applies all migrations). Step 5: commit `feat(SR2): offer words and migration`.

### Task 2: Send offers, nudges and mark unanswered (cron)

**Files:**
- Modify: `src/server/reminders.ts` (`runCertReminders`)
- Create: `src/server/round-offers.ts` (`sendRoundOffers`, `nudgeRoundOffers`)
- Test: `tests/server/round-offers.test.ts`

**Interfaces:**
- Produces: `sendRoundOffers(db, p, eng, clock): Promise<number>` and `nudgeRoundOffers(db, p, eng, clock): Promise<{ nudged: number; unanswered: number }>`. `runCertReminders` calls both per engineer when `serviceRounds` is on and `eng.settings.rounds?.areas.length`, and skips its own pencilled texts for visits these handle (dates ≤ 35 days away that sit on a round day).

- [ ] **Step 1: Failing tests** (fixed clock, fake providers, `simOutbox`):
  - one pencilled SE12 service 35 days ahead → one offer text with "9–11am"; run again → still one;
  - landlord phone with 3 pencilled GSR visits on the same day → **one** text naming all three; 3 reminder rows share a `group_key`;
  - 4 days later, no reply → one nudge; 8 days → status `unanswered`, no third text;
  - opted-out number → nothing sent, status `skipped`;
  - flag off → the existing R4/B4 texts exactly as before.
- [ ] Step 2: FAIL. Step 3: implement (claim the row before sending, as `runCertReminders` does). Step 4: PASS. Step 5: commit `feat(SR2): send round offers and one nudge`.

### Task 3: Replies – YES, OTHER, 1/2, CALL

**Files:**
- Modify: `src/server/sms.ts` (reply routing ~lines 45–75), `src/server/rebook.ts` (`confirmPencilled` takes a list)
- Create in `src/server/round-offers.ts`: `answerRoundOffer`
- Test: `tests/server/round-offers.test.ts`, `scripts/uat-journeys/service-rounds.cjs`

**Interfaces:**
- Consumes: `planVisit`, `roundDays`, `nextFreeTime` (SR1 `src/domain/rounds.ts`).
- Produces: `answerRoundOffer(db, p, eng, from: string, body: string, sid: string, clock): Promise<'booked' | 'choices' | 'moved' | 'call' | null>`. `null` = not an answer to a round offer, so `sms.ts` carries on as today.

- [ ] **Step 1: Failing tests:**
  - YES → the visit (or the whole landlord group) is `booked`, one confirmation via the `bookingConfirm` template, nothing in the inbox;
  - OTHER → status `choosing`, `choices` holds the next two round days in that area inside the visit window with a free time (SR1 `roundDays`/`nextFreeTime`), and the customer gets `choicesText`;
  - then "2" → the pencilled visit moves to choice 2, `booked`, confirmation sent;
  - OTHER with no free choices → `choicesText` with an empty list, an inbox job "Wants a different day – call them back" (reuse `linkChangeToEnquiry` wording);
  - CALL, or any other words while `choosing` → inbox job as above;
  - "1" with no open `choosing` reminder → `null` (normal enquiry).
- [ ] Step 2: FAIL. Step 3: implement. In `sms.ts`, call `answerRoundOffer` first when `serviceRounds` is on; when it returns non-null, return. Step 4: PASS, and the existing `sms`/`reminders`/`rebook` tests stay green.
- [ ] Step 5: journey `SR1`–`SR3` with the simulator: set the clock 35 days before a demo pencilled visit, run the cron (`/api/cron/[job]` as the other journeys do), check the offer text; reply OTHER → choices text; reply 1 → "you're booked" text and the visit shows on the Jobs tab.
- [ ] Step 6: commit `feat(SR2): YES, OTHER and 1/2 replies`.

### Task 4: "Not answered" on the Jobs tab

**Files:**
- Modify: `src/server/reminders.ts` (`listDueSoon` adds `state: 'offered' | 'booked' | 'choosing' | 'unanswered' | null`), the Jobs tab Due soon section (`src/app/(engineer)/inbox/jobs/page.tsx`)
- Test: `tests/server/reminders.test.ts`, journey check `SR4`

- [ ] Step 1: failing test – an unanswered offer appears in `listDueSoon` with `state: 'unanswered'`, and boiler service visits appear too (not only gas safety records) when `serviceRounds` is on.
- [ ] Step 2: FAIL. Step 3: implement. On the Jobs tab, show a "Not answered – give them a ring" group first, each row with a Call button (`tel:` link) and the offered day.
- [ ] Step 4: PASS, journeys green. Step 5: commit `feat(SR2): Not answered list`.
