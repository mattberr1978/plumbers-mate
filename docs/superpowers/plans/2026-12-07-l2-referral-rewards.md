# L2 · Referral rewards – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a tradesperson who saw Plumbers Mate through an engineer's job link, website or documents asks to try it, the lead is tagged to that engineer so Matt can reward them ("affiliate kickback").

**Architecture:** There is no self-serve sign-up or billing yet (K1–K7 are parked), so L2 captures and attributes, it does not pay. Every "Shared by … using Plumbers Mate" link carries `?ref={engineerSlug}`; the public home page shows a short **Try Plumbers Mate** form that stores a `referral_leads` row with the referrer. Matt sees and manages leads and rewards on `/admin/referrals`; the referring engineer sees "People you've introduced" in Settings. Paying rewards is manual (Matt marks "Reward given") until billing exists.

**Tech Stack:** Next.js 15, Drizzle + PGlite, Vitest, Playwright UAT journeys.

**Needs:** L1 merged (its guest page footer gets the referral link).

**Spec:** Backlog entry `L2` in `docs/backlog.md`; Gary (7 Dec 2026): "…then think it's the nuts and pay for it themselves. And I get an affiliate kickback."

## Global Constraints
- Feature flag `referrals`: `demo: true, live: false`.
- `ref` must match an existing engineer slug (`/^[a-z0-9-]{2,60}$/` then lookup); anything else is ignored, never an error.
- Attribution: first referrer wins (stored in a first-party cookie `pm_ref`, 90 days, `SameSite=Lax`, set only when the form page loads with a valid `ref`); a lead keeps its first referrer even if they come back via another link.
- Lead form fields: name (required), mobile (required, UK), trade (chips: Gas engineer · Plumber · Electrician · Builder · Other), area postcode (optional), "How did you hear?" pre-filled from the referrer ("{business}'s job link"). Consent line (exact): `"We'll text you about Plumbers Mate. Reply STOP any time."`
- Spam: same caps as U1 – max 20 leads/hour overall, 3 per mobile per day; honeypot field `website`.
- Reward rule shown to engineers (exact): `"Introduce a trade who joins and you get a month free for each one."` – Assumed; add a question for Gary/Matt: "What reward feels right – a free month, or a share of what they pay?"
- Migration: next free number, `NNNN_referral_leads.sql`; `referral_leads` is Matt's admin data (no RLS policy for `app_tenant` writes; engineers read only their own via a server function using `engineer_id` filter).

## Review Focus
1. **Self-referral** – an engineer filling in the form with their own mobile isn't counted (lead saved, `selfReferral: true`, not shown as a reward).
2. **Existing customer of Plumbers Mate** – a mobile that already belongs to an engineer account is flagged "already a user", not a reward.
3. **Cookie blocked** – no `pm_ref` cookie (private browsing): the `ref` query on the form submission itself is still used.
4. **Referrer later removed** – an engineer who leaves keeps the history; their slug no longer matches new leads.
5. **Lead texts** – the confirmation text to the lead never goes to an opted-out number and never more than once a day.

---

### Task 1: Leads table and attribution rules

**Files:**
- Create: `src/db/migrations/NNNN_referral_leads.sql`, `src/domain/referrals.ts`
- Modify: `src/db/schema.ts`, `src/db/client.ts` (TRUNCATE list)
- Test: `tests/domain/referrals.test.ts`

**Interfaces:**
- Produces:
  - Table `referral_leads`: `id`, `referrer_id uuid null` (engineer), `name`, `phone`, `trade`, `postcode`, `source text` (`'job_link' | 'website' | 'document' | 'direct'`), `self_referral boolean default false`, `already_user boolean default false`, `status text default 'new'` (`'new' | 'contacted' | 'joined' | 'not_interested'`), `reward_given_at timestamptz`, `created_at`.
  - `pickReferrer(cookieRef: string | null, queryRef: string | null): string | null` – cookie first, else query; each must pass the slug regex.
  - `REWARD_COPY` (exact string from Global Constraints).

- [ ] **Step 1: Failing test**
```ts
it('first referrer wins: cookie before query, bad slugs ignored', () => {
  expect(pickReferrer('gary-gas', 'bob-boilers')).toBe('gary-gas');
  expect(pickReferrer(null, 'bob-boilers')).toBe('bob-boilers');
  expect(pickReferrer('../etc', null)).toBeNull();
});
```
- [ ] **Step 2: Run** `npx vitest run tests/domain/referrals.test.ts` – FAIL.
- [ ] **Step 3: Implement** domain + migration + schema.
- [ ] **Step 4: Run** – PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(L2): referral leads table and attribution`

### Task 2: Capture a lead

**Files:**
- Create: `src/server/referrals.ts`
- Modify: `src/app/page.tsx` (home: **Try Plumbers Mate** section + form when flag on; reads `searchParams.ref`, sets `pm_ref`), create `src/app/try/actions.ts`
- Modify: `src/app/site/[slug]/page.tsx` footer, `src/app/d/[token]/page.tsx`, and L1's guest page footer: links to `/?ref={slug}&src={source}`
- Test: `tests/server/referrals.test.ts`

**Interfaces:**
- Produces: `captureLead(db: Db, p: Providers, input: { name: string; phone: string; trade: string; postcode?: string; ref: string | null; source: string; website?: string }, clock: Clock): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }>` – resolves `ref` to an engineer, sets `self_referral` when the phone equals that engineer's mobile or business number, `already_user` when the phone matches any engineer; applies the spam caps; sends one confirmation text from Matt's demo number via the fake/real messenger (copy: `"Thanks {first} – Matt from Plumbers Mate will be in touch. Reply STOP any time."`).
- `listMyReferrals(db: Db, engId: string): Promise<{ name: string; trade: string; status: string; createdAt: Date }[]>` – first name + trade only, no phone.

- [ ] **Step 1: Failing tests:** `'tags the lead to the referring engineer'`, `'self-referral is flagged'`, `'already a user is flagged'`, `'21st lead in an hour stores nothing'`, `'bad ref is ignored, lead still saved'`, `'engineer sees first names only'`.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat(L2): capture referral leads`

### Task 3: Matt's admin page and the engineer's view

**Files:**
- Create: `src/app/admin/referrals/page.tsx`, `src/app/admin/referrals/actions.ts` (re-check admin password in every action, like `admin/features/actions.ts`)
- Modify: `src/app/(engineer)/inbox/more/page.tsx` (Settings: **People you've introduced** row → `/inbox/referrals`), create `src/app/(engineer)/inbox/referrals/page.tsx`
- Create: `scripts/uat-journeys/referrals.cjs`

**Interfaces:**
- Consumes: Task 2.
- Produces: admin actions `setLeadStatus(id, status)`, `markRewardGiven(id)`.

- [ ] **Step 1: Write the journey** with checks `RF1` (guest page footer link → home form → submit → admin list shows the lead tagged "Gary Gas · job link"), `RF2` (Gary's Settings → People you've introduced shows the first name and trade, no phone), `RF3` (Matt marks "Joined" then "Reward given" → Gary's list shows "Joined – reward given ✓").
- [ ] **Step 2: Run** the UAT – RF1–RF3 FAIL.
- [ ] **Step 3: Implement** the pages and actions (engineer pages in the app's van style; admin plain like `/admin/features`).
- [ ] **Step 4: Run** full UAT + `npm test` + `npx eslint .` – PASS.
- [ ] **Step 5: Commit** `feat(L2): referrals admin and engineer view`
