# L4 · Trades and stakeholders on a job – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One job, several trades with their own tasks, and read-only views for the people who need to know – landlord, letting agent, council / housing association, homeowner, solicitor or estate agent.

**Architecture:** Builds on L1. Tasks are rows on the job (`job_tasks`), each assigned to Gary or to an L1 guest; guests tick their own tasks on their `/g/[token]` page. Stakeholders get a separate read-only link `/s/[token]` (`job_viewers` table) showing a status timeline, finished certificates and chosen photos – what they may see depends on their role.

**Tech Stack:** Next.js 15, Drizzle + PGlite, Vitest, Playwright UAT.

**Needs:** L1 merged.

**Spec – best-guess answers (7 Dec 2026, Matt; Gary to confirm on his Questions page):**
- **Who pays / owns the job:** the engineer who creates the job owns it and pays (his subscription). Guests and viewers are free on that job – that's the L2 growth loop.
- **One-off jobs** for now; ongoing contracts (a housing association's repairs) come later with L3.
- **What each role sees:**

| Role | Status timeline | Certificates / documents | Photos | Prices / invoices | Tenant contact |
|---|---|---|---|---|---|
| Landlord · Letting agent · Council / HA | ✓ | ✓ (gas records, warning notices, guests' certificates) | ✓ chosen | ✓ only if they're the bill payer (the job's customer) | ✓ |
| Homeowner (the occupier) | ✓ | ✓ | ✓ chosen | ✓ only if bill payer | – |
| Solicitor · Estate agent | ✓ | ✓ certificates only | – | – | – |

## Global Constraints
- Feature flag `jobViewers` (stakeholder links) and `jobTasks` (tasks), both `demo: true, live: false`.
- Roles (exact keys): `landlord`, `agent`, `council`, `homeowner`, `solicitor`, `estate_agent`; labels "Landlord", "Letting agent", "Council / housing association", "Homeowner", "Solicitor", "Estate agent".
- Viewer token rules as L1 (`randomBytes(24)`, same regex, revocable, `robots: noindex`). Viewers can't post anything.
- Status timeline steps (exact): "Job received" → "Booked for {date}" → "In progress" → "{trade} done" (one per guest task done) → "Certificates issued" → "Complete".
- Invite text to a viewer (exact): `"{business} has shared the progress of the job at {street}, {postcode} with you: {link}"`.
- Max 20 tasks and 5 viewers per job. Migration: next free number, `NNNN_job_tasks_viewers.sql`, RLS like `0009_docs.sql`.

## Review Focus
1. **Role leak** – a solicitor's or estate agent's page must not contain any price, invoice number, tenant name or phone (test the HTML, not just the data).
2. **Bill payer change** – if the job's customer changes, a landlord viewer who is no longer the bill payer stops seeing prices on next load.
3. **Guest removed with open tasks** – their tasks go back to "Unassigned" and Gary is told on the job card.
4. **Viewer link after job complete** – keeps working for 12 months (certificates are needed for sales and audits), unlike guest links (30 days).
5. **Void certificate** – a cancelled document disappears from every viewer page immediately.

---

### Task 1: Tasks on a job

**Files:**
- Create: `src/db/migrations/NNNN_job_tasks_viewers.sql`, `src/domain/job-hub.ts`, `src/server/job-tasks.ts`
- Modify: `src/db/schema.ts` (`jobTasks`, `jobViewers`), `src/db/client.ts`, `src/domain/features.ts`
- Test: `tests/server/job-tasks.test.ts`

**Interfaces:**
- Consumes: L1 `jobGuests`, `listGuests`, `getGuestPage`.
- Produces:
  - Table `job_tasks`: `id`, `engineer_id`, `enquiry_id`, `title text`, `guest_id uuid null` (null = Gary), `done_at timestamptz`, `position int`, `created_at`.
  - `addTask(db, eng, enquiryId: string, input: { title: string; guestId: string | null }): Promise<JobTask>`; `setTaskDone(db, eng, taskId: string, done: boolean, clock)`; `listTasks(db, engId, enquiryId): Promise<JobTask[]>`; `guestSetTaskDone(db, token: string, taskId: string, done: boolean, clock)` (only the guest's own tasks).
  - L1's `removeGuest` now also sets that guest's open tasks to `guest_id = null`.
  - `GuestPage` (L1) gains `tasks: { id: string; title: string; done: boolean }[]` (the guest's own).

- [ ] **Step 1: Failing tests:** `'Gary adds tasks for himself and a guest'`; `'a guest can tick only their own task'`; `'removing a guest unassigns their open tasks'`; `'21st task refused'`.
- [ ] **Step 2: Run** `npx vitest run tests/server/job-tasks.test.ts` – FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat(L4): tasks on a job`

### Task 2: Stakeholder links and what each role sees

**Files:**
- Create: `src/server/job-viewers.ts`, `src/app/s/[token]/page.tsx`, `src/app/s/[token]/doc/[docId]/route.ts` (PDF of a document shown on that page only)
- Modify: `src/server/templates.ts` + `TemplateKey` (`viewerInvite`), `MessageKind` (`viewer_invite`)
- Test: `tests/server/job-viewers.test.ts`

**Interfaces:**
- Produces:
  - Table `job_viewers`: `id`, `engineer_id`, `enquiry_id`, `role text`, `name text`, `phone text`, `email text`, `token text unique`, `revoked_at`, `created_at`.
  - `ROLE_SEES: Record<Role, { prices: 'if_bill_payer' | false; tenant: boolean; photos: boolean; documents: 'all' | 'certificates' }>` in `src/domain/job-hub.ts` (the table above).
  - `inviteViewer(db, p, eng, enquiryId, input: { role: Role; name: string; phone?: string; email?: string }, clock): Promise<{ viewer: JobViewer; texted: boolean; link: string }>`
  - `getViewerPage(db, token: string, clock): Promise<ViewerPage | null>` – `ViewerPage = { role: Role; businessName: string; where: string; timeline: { label: string; at: Date | null }[]; documents: { id: string; label: string; number: string }[]; photoKeys: string[]; prices: { number: string; total: string; status: string }[]; tenant: string | null }`; link lives 12 months after "Complete"; void documents excluded; `prices` only when the role allows and the viewer's phone/email matches the job's customer.
  - `timelineFor(enquiry, booking, tasks, guests, documents): { label: string; at: Date | null }[]` (pure, in `src/domain/job-hub.ts`, exact labels above).

- [ ] **Step 1: Failing tests:** `'solicitor page has certificates and nothing priced or personal'` (asserts on `JSON.stringify(page)` and on the rendered HTML from the page component: no `£`, no `INV-`, no tenant name/phone); `'landlord who is the bill payer sees the invoice total'`; `'void certificate disappears'`; `'timeline labels in order'`; `'link still works 11 months after complete, not 13'`.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement** (page in the website's notebook style; footer "Shared by {business} using Plumbers Mate", with L2's `?ref=` link once L2 is merged).
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat(L4): stakeholder links by role`

### Task 3: Gary's job card and journey

**Files:**
- Modify: `src/app/(engineer)/inbox/[id]/page.tsx` – L1's **Trades on this job** card gains **Tasks** (add, assign to Gary or a trade, tick) and a **Who can see progress** section (add viewer: role chips, name, mobile or email; Copy link; Remove)
- Create: `src/app/(engineer)/inbox/[id]/hub-actions.ts`, `scripts/uat-journeys/job-hub.cjs`

- [ ] **Step 1: Write the journey:** `JH1` Gary adds tasks "Cap gas" (Gary) and "Make good flue hole" (Bob Builder) → Bob's guest page shows only his task; `JH2` Bob ticks it → Gary's card shows it done and the timeline gains "Builder done"; `JH3` Gary adds an estate agent viewer → their page shows the gas record and no `£`; `JH4` Gary adds the landlord (the customer) → their page shows the invoice total.
- [ ] **Step 2: Run** the UAT – JH1–JH4 FAIL.
- [ ] **Step 3: Implement** (`requireEngineer()` in every action).
- [ ] **Step 4: Run** full UAT + `npm test` + `npx eslint .` – PASS.
- [ ] **Step 5: Commit** `feat(L4): job hub card and journey`
