# L1 · Job link and guests – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gary invites another trade (e.g. a builder for remedial work) to one job with a private link; the guest sees only what they need, posts updates and photos, marks their part done – no account.

**Architecture:** A new `job_guests` table (one row per invited guest per enquiry, holding a long random token). Gary's side runs inside `withTenant` (RLS). The guest's side is a public `/g/[token]` page that bypasses RLS by token, exactly like `/d/[token]` documents and `/i/[token]` photo links. Guest posts are stored as `job_updates` rows and photos via the existing `storePhotos`.

**Tech Stack:** Next.js 15 App Router, React 19, Drizzle + PGlite, Vitest, Playwright UAT journeys (`scripts/uat-journeys/`).

**Spec:** Backlog entry `L1` in `docs/backlog.md` and Gary's WhatsApp ideas (7 Dec 2026): "Guest logins – if I need to get a builder in to do remedial work they get a link and job login – then think it's the nuts and pay for it themselves."

## Global Constraints
- Feature flag `jobGuests` in `src/domain/features.ts`: `demo: true, live: false`. Flag off = no button, `/g/[token]` returns 404.
- Token: `randomBytes(24).toString('base64url')`; public lookup rejects anything not matching `/^[A-Za-z0-9_-]{20,64}$/` (same rule as `getPublicDocument`).
- A guest **never** sees the customer's phone number, Gary's other jobs, prices, invoices, or the call recording. They see: job type, address (street + postcode), Gary's notes for them, photos Gary chose, and the defect text.
- Texts only from the engineer's business number; never to opted-out numbers (`isOptedOut`); message kind `guest_invite`.
- Migration: next free number in `src/db/migrations/` at build time, descriptive name `NNNN_job_guests.sql`; tables get RLS like `0009_docs.sql` (ENABLE + FORCE + `tenant_*` policy on `engineer_id`, GRANT to `app_tenant`).
- Max 5 guests per job; guest photo uploads use `validatePhotos` (max 6 per guest, real photo types only).
- Copy (exact): invite text `"{first} from {business} has added you to a job at {street}, {postcode}: {link}"`; guest page footer `"Shared by {business} using Plumbers Mate"` linking to `/` with `?ref={engineerSlug}` (L2 uses this).

## Review Focus
1. **Revoked or job closed** – a guest opening an old link after Gary removed them (or the job is done for 30 days) gets the same "This link has expired" page as a wrong link, never the job.
2. **Customer privacy** – the guest page HTML must not contain the customer's phone number anywhere (including hidden fields or JSON).
3. **Two guests, one job** – guest A cannot see or edit guest B's updates unless Gary ticked "show to all guests".
4. **Same person invited twice** – inviting a mobile that's already a guest on that job reuses the row and re-sends the link, doesn't create a duplicate.
5. **Opted-out guest number** – invite is saved and the link shown to Gary to send himself (copy button), no text sent, with a note why.

---

### Task 1: Schema and guest domain rules

**Files:**
- Create: `src/db/migrations/NNNN_job_guests.sql`
- Modify: `src/db/schema.ts` (add `jobGuests`, `jobUpdates`; add `'guest_invite'` to `MessageKind`)
- Modify: `src/db/client.ts` (`createTestDb` TRUNCATE list: add `job_guests, job_updates`)
- Create: `src/domain/guests.ts`
- Test: `tests/domain/guests.test.ts`

**Interfaces:**
- Produces:
  - Table `job_guests`: `id uuid pk`, `engineer_id uuid not null`, `enquiry_id uuid not null`, `name text not null`, `trade text not null` (e.g. "Builder"), `phone text`, `token text not null unique`, `note text not null default ''`, `photo_keys text[] not null default '{}'` (photos Gary shares), `show_all boolean not null default false`, `done_at timestamptz`, `revoked_at timestamptz`, `created_at timestamptz not null`.
  - Table `job_updates`: `id uuid pk`, `engineer_id`, `enquiry_id`, `guest_id uuid null` (null = Gary), `text text not null default ''`, `photo_keys text[] not null default '{}'`, `created_at`.
  - `src/domain/guests.ts`: `TRADES = ['Builder','Electrician','Plasterer','Plumber','Roofer','Other'] as const`; `guestLinkLive(g: { revokedAt: Date|null }, jobDoneAt: Date|null, now: Date): boolean` (false if revoked or job done more than 30 days before `now`); `streetAndPostcode(address: string|null, postcode: string|null): string`.

- [ ] **Step 1: Write the failing test** `tests/domain/guests.test.ts`
```ts
it('a link is live until revoked, or 30 days after the job is done', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  expect(guestLinkLive({ revokedAt: null }, null, now)).toBe(true);
  expect(guestLinkLive({ revokedAt: new Date('2026-12-06') }, null, now)).toBe(false);
  expect(guestLinkLive({ revokedAt: null }, new Date('2026-11-08T10:00:00Z'), now)).toBe(true);
  expect(guestLinkLive({ revokedAt: null }, new Date('2026-11-06T10:00:00Z'), now)).toBe(false);
});
it('shows the guest the street and postcode only', () => {
  expect(streetAndPostcode('Flat 2, 4 Elm Road, Lee, London', 'SE12 9XX')).toBe('4 Elm Road, SE12 9XX');
  expect(streetAndPostcode(null, 'SE12 9XX')).toBe('SE12 9XX');
});
```
- [ ] **Step 2: Run** `npx vitest run tests/domain/guests.test.ts` – expect FAIL (module not found).
- [ ] **Step 3: Implement** `src/domain/guests.ts` and the migration + schema. `streetAndPostcode` keeps the first comma part that starts with a house number (`/^\d+[a-z]?\s/i`), else the first part; flat numbers are dropped from the guest view.
- [ ] **Step 4: Run** `npx vitest run tests/domain/guests.test.ts && npm run typecheck` – PASS.
- [ ] **Step 5: Commit** `feat(L1): job guests schema and link rules`

### Task 2: Gary invites, lists and removes guests

**Files:**
- Create: `src/server/guests.ts`
- Modify: `src/domain/features.ts` (flag `jobGuests`), `src/server/templates.ts` (template `guestInvite` with the exact copy above), `src/domain/types.ts` (`TemplateKey` += `'guestInvite'`)
- Test: `tests/server/guests.test.ts`

**Interfaces:**
- Consumes: `withTenant`, `getEnquiry(db, engId, id)`, `isOptedOut`, `recordOutbound`, `render(eng, key, vars)`, `storedPhone`.
- Produces:
  - `inviteGuest(db: Db, p: Providers, eng: Engineer, enquiryId: string, input: { name: string; trade: string; phone: string; note: string; photoKeys: string[] }, clock: Clock): Promise<{ guest: JobGuest; texted: boolean; link: string; reason?: string }>` – reuses the row when the same normalised phone is already a live guest on that job; throws `GuestError` for >5 guests, missing name, unknown photo keys (must be a subset of the enquiry's `photoKeys`).
  - `listGuests(db, engId: string, enquiryId: string): Promise<JobGuest[]>`
  - `removeGuest(db, eng: Engineer, guestId: string, clock): Promise<void>` (sets `revokedAt`)
  - `guestLink(token: string): string` → `${APP_URL}/g/${token}`

- [ ] **Step 1: Write failing tests** in `tests/server/guests.test.ts`:
  - `'invites a guest, texts them the link from the business number'` – asserts one `sim_outbox` text to the guest with body matching `/has added you to a job at 4 Elm Road, SE12 9XX: http.*\/g\//`, `texted: true`.
  - `'inviting the same mobile twice reuses the guest and re-sends'` – two calls → `listGuests` length 1, two texts.
  - `'opted-out number: saved, link returned, no text'` – `texted: false`, `reason` contains `"asked not to get texts"`.
  - `'refuses a sixth guest'` – throws `GuestError`.
  - `'another engineer cannot list or remove my guests'` – second engineer's `listGuests` → `[]`; `removeGuest` affects 0 rows.
  - `'flag off: inviteGuest throws'`.
- [ ] **Step 2: Run** `npx vitest run tests/server/guests.test.ts` – FAIL.
- [ ] **Step 3: Implement** `src/server/guests.ts` with the signatures above.
- [ ] **Step 4: Run** the test file – PASS.
- [ ] **Step 5: Commit** `feat(L1): invite, list and remove job guests`

### Task 3: The guest's page `/g/[token]`

**Files:**
- Create: `src/app/g/[token]/page.tsx`, `src/app/g/[token]/actions.ts`, `src/app/g/[token]/form.tsx` (client: update text + photos + "Mark my part done")
- Modify: `src/server/guests.ts`
- Test: `tests/server/guests.test.ts`

**Interfaces:**
- Produces:
  - `getGuestPage(db: Db, token: string, clock: Clock): Promise<GuestPage | null>` where `GuestPage = { guestName: string; trade: string; businessName: string; ownerFirstName: string; engineerSlug: string; jobType: string; where: string; note: string; defect: string | null; photoKeys: string[]; updates: { who: string; text: string; photoKeys: string[]; at: Date }[]; done: boolean }` – bypasses RLS by token (comment why, like `getPublicDocument`); `null` when the token is bad, revoked, flag off, or `guestLinkLive` is false. `defect` = the enquiry `summary`. `updates` = Gary's updates + this guest's own, + other guests' only when `showAll`.
  - `postGuestUpdate(db: Db, p: Providers, token: string, input: { text: string; photos: Photo[]; done: boolean }, clock: Clock): Promise<void>` – text max 2000 chars; photos via `validatePhotos(photos, existingForThisGuest)` then `storePhotos`; `done: true` sets `doneAt` and texts Gary (`sendEngineerSms`, kind `customer_reply`): `"{guest} ({trade}) says their part is done at {where}: {inboxLink}"`.
  - Guest photos served by `/api/files/...` must be allowed for **Gary** (extend `canAccessFile` to also match `job_updates.photo_keys` and `job_guests.photo_keys` for that engineer) and for the guest via a new route `src/app/g/[token]/file/[...key]/route.ts` that only serves keys in that guest's page.

- [ ] **Step 1: Write failing tests:**
  - `'guest page shows the job but never the customer phone'` – `JSON.stringify(await getGuestPage(...))` does not contain the enquiry's `customerPhone` digits; contains `'4 Elm Road, SE12 9XX'`.
  - `'revoked link gives nothing'` – after `removeGuest`, `getGuestPage` → `null`.
  - `'guest A does not see guest B updates unless show all'`.
  - `'marking done texts Gary once'` – two `done: true` posts → one text.
  - `'guest can only fetch files on their own page'` – route handler with another job's key → 404.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement** the server functions, file route and the page (site look: cream, ink borders, Barlow Condensed headings like W3; footer copy and `?ref=` link from Global Constraints; `robots: { index: false }`).
- [ ] **Step 4: Run** tests – PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(L1): guest job page with updates, photos and done`

### Task 4: Gary's side on the enquiry page, and the journey

**Files:**
- Modify: `src/app/(engineer)/inbox/[id]/page.tsx` (a **Trades on this job** card: guests with trade, status "Invited / Updated 2h ago / Done ✓", **Remove**, **Copy link**; an **Add a trade** form: name, trade chips from `TRADES`, mobile, note, tick photos to share, "Let them see other trades' updates")
- Create: `src/app/(engineer)/inbox/[id]/guest-actions.ts`
- Modify: enquiry timeline to show `job_updates` (who, text, photos, time), with a **Message the trades** box so Gary can post an update (text + photos) that guests see
- Modify: `src/server/guests.ts` – add `postEngineerUpdate(db: Db, eng: Engineer, enquiryId: string, input: { text: string; photos: Photo[] }, clock: Clock): Promise<void>` (stored with `guest_id` null; test `'Gary\'s update shows on every guest page'` in `tests/server/guests.test.ts`)
- Create: `scripts/uat-journeys/job-guests.cjs`

**Interfaces:**
- Consumes: Task 2 and 3 functions.

- [ ] **Step 1: Write the journey** `job-guests.cjs` with checks:
  - `JG1` Gary adds "Bob Builder, Builder, 07700 900961, note 'Make good the flue hole'" → card shows "Invited"; simulator outbox has the invite text.
  - `JG2` Opening the link (from the outbox) shows `'Make good the flue hole'` and not the customer's number.
  - `JG3` Guest posts "Done, filled and painted" with a photo and taps **Mark my part done** → Gary's enquiry shows the update and "Done ✓"; Gary gets the text.
  - `JG3b` Gary posts "Gas capped, safe to work" → the guest page shows it.
  - `JG4` Gary taps **Remove** → the link shows "This link has expired".
- [ ] **Step 2: Run** the UAT run (commands in `.github/workflows/ci.yml` "Demo journeys") – JG1–JG4 FAIL.
- [ ] **Step 3: Implement** the card, form and actions (`requireEngineer()` in every action).
- [ ] **Step 4: Run** the full UAT + `npm test` + `npx eslint .` – all PASS.
- [ ] **Step 5: Commit** `feat(L1): trades on a job card and journey`
