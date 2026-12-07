# L3 · Surveys and materials lists in – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gary adds a surveyor's survey or materials list (PDF, photo or pasted text) and gets a job with the works, a materials checklist, the client's order number and target date – plus a parts list he can send to his merchant.

**Architecture:** A `SurveyReader` provider (fake rules-based reader in demo and tests; real AI reader only when `ANTHROPIC_API_KEY` is set) turns the file or text into a `ReadSurvey` object. Gary checks it on a review screen, then **Create job** calls J2's `createManualJob` and stores the materials and works on the job. The parts list goes out with D2's share sheet.

**Tech Stack:** Next.js 15, Drizzle + PGlite, Vitest, Playwright UAT. `pdfjs-dist` (already a dev dependency) moves to dependencies for PDF text.

**Spec – best-guess answers (7 Dec 2026, Matt; Gary to confirm on his Questions page):**
- **Who sends them:** letting / managing agents and a housing association's surveyors, as *works orders*.
- **Format:** an email with a PDF attached (sometimes phone photos of a paper sheet). For the demo: **upload a PDF or photo, or paste the email text** – a forwarding email address comes later (needs an inbound email service).
- **What's in one:** client name and order / PO number, property address, tenant name and phone, priority or target date, a list of works (defects) and a materials list (item, quantity, sometimes a product code).
- **Pricing:** Gary works to the client's agreed rates, or prices it himself; the plan creates **draft invoice lines** with no prices filled in.
- **"The right person":** assumed to be a contact at a managing agent or housing association – the first business customer.

## Global Constraints
- Feature flag `surveysIn`: `demo: true, live: false`.
- Upload: one PDF (max 10 MB) or up to 6 photos (real photo types only, `validatePhotos`), or pasted text (max 20,000 chars).
- The AI reader gets the survey text/images but the **review screen is always shown** – nothing becomes a job without Gary tapping **Create job**. Every field is editable there.
- Real AI only when `ANTHROPIC_API_KEY` is set; otherwise the fake reader (works on the three demo surveys and any text with the same labels). No key → still usable: Gary fills the review screen by hand.
- Demo surveys are **fictional** (Ofcom drama numbers, made-up addresses, invented agent "Lewisham Lettings Ltd" and "Riverside Homes HA"), in `data/demo-surveys/`.
- Merchant parts list copy (exact): `"Parts for {ref} – {street}, {postcode}:\n{qty} x {item}{code}\n…\nThanks, {first} ({business})"`.
- Migration: next free number, `NNNN_surveys.sql`.

## Review Focus
1. **Scanned PDF with no text layer** – falls back to "Couldn't read this one – add the details yourself" with the file still attached, never a crash.
2. **Two works orders in one PDF** – the review screen says "This looks like 2 orders" and lets Gary create both (fake reader splits on repeated "Order no").
3. **Same order sent twice** – an order number already used on one of Gary's jobs warns "Already a job: ORD-1234 at 4 Elm Road" with a link, and doesn't create a duplicate unless he insists.
4. **Tenant phone in the survey** – saved on the job's customer contact (so Gary can ring them) but never put in the merchant parts list.
5. **Quantities like "2no", "x3", "1 pack"** – parsed to a number and a unit; anything unclear keeps the original text.

---

### Task 1: Survey reader (domain + fake + AI provider)

**Files:**
- Create: `src/domain/survey.ts`, `src/providers/survey-reader/fake.ts`, `src/providers/survey-reader/anthropic.ts`, `src/providers/survey-reader/index.ts`
- Modify: `src/providers/index.ts`, `src/providers/types.ts` (add `surveyReader: SurveyReader`), `package.json` (`pdfjs-dist` to dependencies)
- Create: `data/demo-surveys/lewisham-lettings-order.txt`, `riverside-homes-survey.txt`, `two-orders.txt`
- Test: `tests/domain/survey.test.ts`, `tests/providers/survey-reader.test.ts`

**Interfaces:**
- Produces:
  - `ReadSurvey = { client: string; orderRef: string | null; address: string; postcode: string | null; tenantName: string | null; tenantPhone: string | null; targetDate: string | null /* YYYY-MM-DD */; priority: 'emergency' | 'urgent' | 'routine' | null; works: string[]; materials: { item: string; qty: number | null; unit: string | null; code: string | null; raw: string }[] }`
  - `parseQty(raw: string): { qty: number | null; unit: string | null }` – `'2no'`→`{2,null}`, `'x3'`→`{3,null}`, `'1 pack'`→`{1,'pack'}`, `'some'`→`{null,null}`.
  - `interface SurveyReader { read(input: { text?: string; images?: Uint8Array[] }): Promise<ReadSurvey[]> }` (array: one per order found).
  - `pdfText(data: Uint8Array): Promise<string>` in `src/domain/survey.ts` (pdfjs; returns `''` when no text layer).
  - Anthropic reader: one call, JSON out, validated with zod against `ReadSurvey`; on any failure returns `[]` (caller shows the manual form).

- [ ] **Step 1: Failing tests** – `parseQty` cases above; `'fake reader reads the Lewisham Lettings order'` asserts `orderRef 'LL-20418'`, `postcode 'SE13 5AB'`, `works` length 3, a material `{ item: 'Grundfos UPS2 pump', qty: 1 }`; `'two orders give two results'`; `'no API key → fake reader is used'`.
- [ ] **Step 2: Run** `npx vitest run tests/domain/survey.test.ts tests/providers/survey-reader.test.ts` – FAIL.
- [ ] **Step 3: Implement** the domain, demo files (fictional) and both readers. Fake reader: labelled lines (`Order no:`, `Address:`, `Tenant:`, `Target date:`, `Works:` bullet list, `Materials:` bullet list).
- [ ] **Step 4: Run** – PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(L3): survey reader with fake and AI providers`

### Task 2: Store surveys and turn one into a job

**Files:**
- Create: `src/db/migrations/NNNN_surveys.sql`, `src/server/surveys.ts`
- Modify: `src/db/schema.ts` (table `surveys`; enquiries gain `order_ref text`, `materials jsonb not null default '[]'`, `works jsonb not null default '[]'`), `src/db/client.ts` (TRUNCATE list)
- Test: `tests/server/surveys.test.ts`

**Interfaces:**
- Consumes: `createManualJob(db, p, eng, ManualJobInput, clock)` (J2), `providers.surveyReader`, `providers.files`.
- Produces:
  - Table `surveys`: `id`, `engineer_id`, `file_keys text[]`, `text text`, `read jsonb` (ReadSurvey[]), `status text` (`'new' | 'job_created' | 'dismissed'`), `enquiry_ids uuid[] default '{}'`, `created_at` – RLS like `0009_docs.sql`.
  - `addSurvey(db, p, eng, input: { text?: string; pdf?: { name: string; data: Uint8Array }; photos?: Photo[] }, clock): Promise<Survey>` – stores files, reads (PDF → `pdfText`; empty → images not sent, `read: []`).
  - `duplicateOrder(db, engId, orderRef: string): Promise<{ enquiryId: string; where: string } | null>`
  - `createJobFromSurvey(db, p, eng, surveyId: string, index: number, edited: ReadSurvey, opts: { allowDuplicate?: boolean }, clock): Promise<{ enquiryId: string }>` – customer = the client (type Letting agent, name `edited.client`), job address from the survey, `kind` `'other'`, `when: null` (Not booked yet) unless `targetDate`, notes = works list; stores `orderRef`, `materials`, `works` on the enquiry; tenant name/phone go into the job's site contact (C8's `tenantName/tenantPhone` on the property).
  - `partsListText(eng: Engineer, enquiry: Enquiry): string` – exact copy from Global Constraints; never includes tenant details.

- [ ] **Step 1: Failing tests:** `'creates a job with order ref, works and materials from the demo order'`; `'duplicate order number warns and does not create'`; `'allowDuplicate creates it anyway'`; `'parts list has the items and never the tenant phone'`; `'another engineer cannot see my surveys'`; `'scanned PDF with no text: saved, read is empty'`.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat(L3): surveys stored and turned into jobs`

### Task 3: Screens and journey

**Files:**
- Create: `src/app/(engineer)/inbox/surveys/page.tsx` (list + **Add a survey**: upload PDF/photos or paste text), `src/app/(engineer)/inbox/surveys/[id]/page.tsx` (review screen: one card per order found, all fields editable, materials as an editable checklist, duplicate warning, **Create job** / **Dismiss**), `src/app/(engineer)/inbox/surveys/actions.ts`
- Modify: Paperwork hub (row **Surveys and works orders** with "2 new"), enquiry page (an **Order LL-20418** chip, **Works** list, **Materials** checklist with tick boxes, **Send parts list** button using D2's share with `partsListText`), J2's **+ New job** page (link "From a survey or works order →")
- Create: `scripts/uat-journeys/surveys.cjs`

- [ ] **Step 1: Write the journey:** `SV1` paste the demo Lewisham Lettings text → review shows order `LL-20418`, 3 works, the pump; `SV2` **Create job** → enquiry shows the order chip, works and materials; `SV3` **Send parts list** opens the share fallback with the pump line and no tenant phone; `SV4` pasting it again warns "Already a job".
- [ ] **Step 2: Run** the UAT – SV1–SV4 FAIL.
- [ ] **Step 3: Implement** the screens (van style; materials tick boxes save on tap).
- [ ] **Step 4: Run** full UAT + `npm test` + `npx eslint .` – PASS.
- [ ] **Step 5: Commit** `feat(L3): surveys screens, parts list and journey`
