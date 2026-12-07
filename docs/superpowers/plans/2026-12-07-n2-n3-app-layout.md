# N2 + N3 · An app laid out around Gary's day – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The engineer app is organised around how Gary's day actually flows – who needs me, what's on today, the job from first call to paid – so every screen shows the next sensible thing and the rest is one layer down.

**Architecture:** No new data. Re-arrange existing pages and components: new bottom bar, a grouped Inbox, the **job page** turned into a step-by-step flow with sub-pages, a Today-first Jobs tab, a **Customers** tab as the hub for people and properties, a slimmer Paperwork hub. Two backlog jobs: **N2** (bar, Inbox, job flow – Tasks 1–4) then **N3** (Jobs, Customers, Paperwork, Settings – Tasks 5–8).

**Tech Stack:** Next.js 15, React 19, Tailwind v4 tokens (van style: `DESIGN.md`), Vitest, Playwright UAT journeys.

**Spec – the review (Matt, 7 Dec 2026: "make the layout make sense and make you smile, group things together in flows … I don't mind multi-layered journeys – drop the fault finder"). What's wrong today, seen at 390px:**
1. **Inbox is one long flat list** (20 enquiries, 2,500px). Gas smells, big jobs and "missed call, no message" sit in one column; the screen doesn't say what to do first. **Log out** sits in the header next to **+ New job**.
2. **The enquiry page is a pile of buttons** (~1,900px): Fault finder, Save as customer, Call back, Book it, Done / Later / Not for me, then Trades, Tasks, Who can see progress and Copy to GasApp all open at once, whatever the job's stage. A gas-smell enquiry shows **Book it** next to the safety warning.
3. **The job's life is scattered**: book it on the enquiry, see it on Jobs, start the record from Paperwork, the invoice from Paperwork again, share from Everything you've sent. Nothing says "you're here, next is…".
4. **Jobs opens with date filters** (six chips, a date box, Pick dates) above an empty day; the day plan and pencilled-in services are below the fold.
5. **Customers are buried** in Paperwork → People and places, yet every record, invoice and repeat job hangs off a customer and property.
6. **Paperwork mixes starting things, unfinished things and lists**, and has a Tools section for the (dropped) fault finder.

## Global Constraints
- **Bottom bar (exact, 5 tabs):** **Inbox** · **Jobs** · **Customers** · **Paperwork** · **More** (renamed from Settings – it holds settings, help and log out). Icons: Inbox, CalendarDays, Users, FileText, Menu. Inbox keeps the red new-count badge.
- **One primary action per screen**, full width at thumb height; secondary actions as a row of outline buttons; everything else behind **More options ›** (a sheet) or a sub-page. Max 3 buttons visible in any action row.
- **Safety first:** a gas-smell enquiry shows only the emergency banner, **Call now** and **Done**; booking, trades and paperwork are hidden until Gary taps "Made safe – carry on".
- Names follow N1 (the words you tap are the title you land on). Back always returns to where you came from.
- Fault finder: removed (flag already `demo: false`) – delete its UI, server, domain, provider and tests; keep migration `0022_fault_finder.sql` (never edit a merged migration) and add `NNNN_drop_fault_finds.sql` that drops the table.
- **Smiles (small, everywhere):** a progress line on the job ("Booked → On site → Paperwork → Paid"); a tick-and-slide when something moves on ("Booked for Tue 3pm ✓"); warm empty states with one action ("All caught up – nothing to call back. Kettle on."); counts on every hub row ("3 to finish").
- All existing demo journeys keep passing (update selectors only where the layout moved); new journey `layout.cjs` per task below. Phone first (375px), no horizontal scroll, every page under 1,200px tall at 375px except long lists.

## Review Focus
1. **A gas-smell enquiry** – no Book it, Trades, invoice or record actions visible until "Made safe – carry on" (test the page, not just data).
2. **Feature flags off (a real engineer with paperwork off)** – Customers and Paperwork tabs hide, the bar shows Inbox · Jobs · More, and no step in the job flow links to a hidden page.
3. **A job with no customer saved** – the Paperwork step offers "Save as customer" first, pre-filled, then carries on to the record (never a dead end).
4. **Deep link after the change** – old URLs (`/inbox/more`, `/inbox/paperwork`, `/inbox/documents`, `/inbox/customers`) still open the right page (redirects where renamed).
5. **Back from a sub-page** – back from Trades, Tasks, Who can see progress or Remote help lands on the job page at the same step, not the Inbox.

---

## N2 (Tasks 1–4)

### Task 1: Remove the fault finder
**Files:** delete `src/app/(engineer)/inbox/fault-finder/`, `src/server/fault-finder.ts`, `src/domain/kt.ts`, `src/providers/advisor/`, `tests/server/fault-finder.test.ts`, `tests/providers/advisor.test.ts` advisor cases (keep the `withHardLimit` test), the `faultFinder` flag, entry points in `inbox/[id]/page.tsx`, `jobs/page.tsx`, `paperwork/page.tsx`; `advisor` from `Providers`; create `src/db/migrations/NNNN_drop_fault_finds.sql` (`DROP TABLE IF EXISTS fault_finds;`), remove `faultFinds` from `schema.ts` and the TRUNCATE list.
- [ ] Step 1: `grep -rn "fault-finder\|faultFind\|advisor" src tests scripts` lists only `providers/hard-limit.ts` and its test after the change.
- [ ] Step 2: `npm run typecheck && npm test` – PASS.
- [ ] Step 3: Commit `chore(N2): remove the fault finder`

### Task 2: Five-tab bar and More
**Files:** Modify `src/components/inbox/tabs.tsx` (`AppTab = 'inbox' | 'jobs' | 'customers' | 'paperwork' | 'more'`); rename the Settings hub title to **More** (`/inbox/more`, sections: Your calls · Your business · Share Plumbers Mate · Help · **Log out** at the bottom); remove Log out from the Inbox header; every page's `active` updated (customers pages → `customers`).
**Interfaces:** Produces `AppTabs({ eng, active: AppTab, newCount })` unchanged signature.
- [ ] Step 1: Journey `LY1` – bar reads Inbox, Jobs, Customers, Paperwork, More; Inbox header has no Log out; More has Log out last.
- [ ] Step 2: Run UAT – LY1 FAIL. Step 3: implement. Step 4: UAT + `npm test` PASS. Step 5: Commit `feat(N2): five-tab bar, More`

### Task 3: Inbox grouped by what to do first
**Files:** Modify `src/app/(engineer)/inbox/page.tsx`, `src/server/inbox.ts`.
**Interfaces:** Produces `groupInbox(items: InboxItem[]): { key: 'urgent' | 'big' | 'callBack' | 'waiting'; title: string; items: InboxItem[] }[]` (pure, in `src/domain/inbox-groups.ts`): **Urgent – call first** (gas smell, no heat with vulnerable, then no heat), **Big jobs** (install), **To call back** (the rest, oldest first), **Waiting on them** (replied with photos requested / snoozed). Empty groups hidden.
- Header: name, "N to call back", compact answerphone switch on the right (no separate card), **+ New job** as a round button bottom-right above the bar.
- Each group: condensed-caps title with count; **Show all (12)** after the first 5 in To call back.
- Empty: "All caught up – nothing to call back. Kettle on." with **+ New job**.
- [ ] Step 1: Unit tests for `groupInbox` (order and membership, incl. gas before vulnerable); journey `LY2` (groups in order, gas enquiry under Urgent, Show all expands).
- [ ] Step 2–5: run (FAIL) · implement · run (PASS) · commit `feat(N2): inbox grouped by what to do first`

### Task 4: The job page as a flow
**Files:** Modify `src/app/(engineer)/inbox/[id]/page.tsx`; create `src/domain/job-stage.ts`, `src/app/(engineer)/inbox/[id]/people/page.tsx` (Trades, Tasks, Who can see progress – L1/L4 cards move here), `src/app/(engineer)/inbox/[id]/more-options.tsx` (sheet: Copy to GasApp, Not for me, Save as customer when not saved, Remote help → `/inbox/[id]/troubleshoot`).
**Interfaces:** Produces `jobStage(e: Enquiry, b: Booking | null, docs: Document[]): 'new' | 'booked' | 'onSite' | 'paperwork' | 'paid' | 'done'` and `nextAction(stage): { label: string; href?: string; action?: string }`:
- `new` → primary **Call back** (secondary: Text · Book it · Later)
- `booked` → primary **On my way** on the day, else **Directions**; shows the booking with Change / Cancel
- `onSite` (after On my way or the booked time) → primary **Start the paperwork** → chooser: Gas safety record · Service record · Warning notice · Just an invoice
- `paperwork` (record signed, no invoice) → primary **Make the invoice** (pre-filled from the job)
- `paid`/`done` → "All done ✓ – next service pencilled for …" and **Share**.
- Top: who / where / what + flags; a **progress line** Booked → On site → Paperwork → Paid with the current step highlighted. Below: one primary, up to 3 secondary, then rows: **People on this job ›** (count), **Messages ›** (timeline), **Customer ›**, **More options**.
- Gas smell: Review Focus 1.
- [ ] Step 1: Unit tests for `jobStage`/`nextAction` (each stage; gas smell → only Call now); journey `LY3`: new enquiry shows Call back as the only primary; after Book it the progress line moves to Booked and shows Directions; People on this job opens the sub-page and back returns to the job.
- [ ] Step 2–5: run · implement · run (full UAT + `npm test`) · commit `feat(N2): job page as a flow`

## N3 (Tasks 5–8) – **Needs:** N2

### Task 5: Jobs – today first
**Files:** Modify `src/app/(engineer)/inbox/jobs/page.tsx`.
- Order: **Today** (C6 day plan: ordered, travel times, On my way on the next one) → **This week** → **Pencilled in** (B4, softer) → **Find a date ›** (the J1 chips and date range move to a sheet). Empty today: "Nothing booked today – 20 enquiries waiting ›".
- [ ] Journey `LY4`: Today is first; date chips are behind Find a date; pencilled-in listed apart. Run · implement · run · commit `feat(N3): jobs today first`

### Task 6: Customers tab – the hub for people and places
**Files:** Modify `src/app/(engineer)/inbox/customers/page.tsx`, `customers/[id]/page.tsx`.
- List: C9 search on top, **Landlords and agents** and **Homeowners** groups, each row with properties count and "gas check due" badge.
- Customer page: header with name, type, **Call** / **Text** / **Directions** row (E2 when built), then **Properties ›** (each: address, gas check due date, last service, **Start gas record**), **Jobs** (history), **Paperwork** (records, invoices with status), **Save to contacts**.
- [ ] Journey `LY5`: open a landlord → property → Start gas record lands on the record with the landlord and address filled. Run · implement · run · commit `feat(N3): customers hub`

### Task 7: Paperwork – start, finish, find
**Files:** Modify `src/app/(engineer)/inbox/paperwork/page.tsx`.
- Sections: **Start** (4 tiles: Gas safety record · Invoice · Warning notice · Works order in) → **Needs finishing** (drafts with what's missing: "Sign it", "Add an appliance") → **Money** (owed, overdue – one row) → **Due soon** (gas checks) → **Find** (Gas safety records ›, Invoices ›, Everything you've sent ›). No Tools section; Customers moved to its own tab; business-details nag stays at the top until filled.
- [ ] Journey `LY6`: a draft record appears under Needs finishing with its missing step; tapping it opens that step. Run · implement · run · commit `feat(N3): paperwork start, finish, find`

### Task 8: Old links, sizes, and one walkthrough
**Files:** Create `src/app/(engineer)/inbox/settings-hub-redirects.ts` only if needed (Next redirects in `next.config.ts` for any renamed URL); `scripts/uat-journeys/layout.cjs` final check.
- [ ] Journey `LY7`: at 375px no page in the bar's top level is wider than the screen; Inbox, Jobs, Customers, Paperwork and More each under 1,200px tall with the demo data (except long lists below a "Show all"); old URLs open the right pages. Run · fix · run · commit `feat(N3): layout checks`
