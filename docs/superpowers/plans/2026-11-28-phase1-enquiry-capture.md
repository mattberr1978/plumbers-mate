# Phase 1 Enquiry Capture (Demo Mode) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A multi-tenant web app that captures every phone, SMS and web enquiry for a one-man-band gas engineer. It sends instant SMS acknowledgements and gives the engineer a mobile inbox ranked by urgency and van travel time. The app is fully runnable in demo mode with fake Twilio, maps, transcription and storage.

**Architecture:** One Next.js (App Router) app serves the public engineer websites, Twilio-shaped webhooks, the engineer inbox and an admin phone simulator. Business logic lives in plain TypeScript services under `src/server/` that depend on provider interfaces (`src/providers/`). Each provider has a fake implementation now; real ones come in a later "go live" plan. Postgres (embedded PGlite in demo/tests, Supabase Postgres later) holds all data, and row-level security isolates each engineer's rows.

**Tech Stack:** Next.js 15 + React 19 + TypeScript (strict), Drizzle ORM, `@electric-sql/pglite` (demo/test DB), Zod, `jose` (session cookies), `date-fns` + `date-fns-tz`, `fast-xml-parser` (simulator TwiML reading), Tailwind CSS, Vitest, Playwright (one smoke test).

**Spec:** `docs/superpowers/specs/2026-11-28-phase1-enquiry-capture-design.md`

**Out of scope for this plan (later "go live" plan):** real Twilio, real speech-to-text, the Google Routes API, Supabase hosting/storage, the LLM postcode fallback, deployment to Vercel, and Gary's custom domain DNS. Every one of these sits behind an interface defined here.

## Global Constraints

- All dates and times are evaluated in **Europe/London**, never server-local or UTC.
- Gas emergency copy, verbatim, in the phone menu and on the website: "If you smell gas, hang up and call 0800 111 999 now." The website version is: "Smell gas? Call the National Gas Emergency number 0800 111 999 now."
- No automatic prices, no self-booking, no gas safety advice beyond the emergency line.
- Job types and phone digits: 1 `no_heat` "No heating or hot water", 2 `service_cert` "Boiler service or landlord gas safety certificate", 3 `install` "New boiler / boiler quote", 4 `plumbing` "Other plumbing", 5 `other` "Anything else".
- Urgency order: `no_heat` (1) > `install` (2) > `service_cert` (3) > `plumbing` (4) > `other` (5). Enquiries with no job type sort as 5.
- Default engineer settings: ring-through 20 seconds; callback-from time 15:00; workdays Mon–Fri; digest at 15:00 on workdays; travel bands green < 20 min, amber 20–40 min, red > 40 min; outside-area max 60 min; retention 365 days.
- SMS goes only to UK mobiles (E.164 `+447…`). Landlines and withheld numbers never get SMS.
- Every enquiry belongs to exactly one engineer. Tenant tables are protected by Postgres RLS, and the app uses a non-superuser role for tenant queries.
- No WhatsApp anywhere in Phase 1.
- `PROVIDERS=fake` is the only supported value in this plan. Read it from `src/config.ts`.

## Review Focus

1. **Twilio retries the same webhook** (same `CallSid`/`RecordingSid`/`MessageSid`). The expected result is exactly one enquiry and exactly one SMS. Tests are in Task 4 and Task 5.
2. **Withheld or anonymous caller ID** (`From` = `anonymous`, `+266696687`, empty). The enquiry is still created, flagged "no number", no SMS is attempted and nothing crashes. Tests are in Task 4 and Task 5.
3. **Time-of-day edge cases in London**: 14:59 BST vs UTC, Friday after 3pm, Saturday, and the clocks-change weekend. The acknowledgement phrase and digest must use London time. Tests are in Task 2 and Task 11.
4. **The same customer calls twice, or calls then texts**: attach to their open enquiry from the last 24h instead of creating a duplicate, and don't send a second acknowledgement within 24h. Tests are in Task 4.
5. **Customer replies STOP**: no further SMS goes to that number for that engineer. Gary still sees the enquiry. Tests are in Task 6.

---

## File Structure

```
plumbers-mate/
  package.json, tsconfig.json, next.config.ts, drizzle.config.ts, vitest.config.ts, playwright.config.ts, .env.example
  src/config.ts                      env parsing (Zod): PROVIDERS, SESSION_SECRET, ADMIN_PASSWORD, APP_URL, DATA_DIR
  src/db/schema.ts                   Drizzle tables
  src/db/client.ts                   getDb(), withTenant()
  src/db/migrations/0001_init.sql    tables + RLS + app_tenant role
  src/db/seed.ts                     demo engineer "Gary Gas" + sample enquiries
  src/domain/types.ts                JobType, EnquirySource, EnquiryStatus, Outcome, EngineerSettings
  src/domain/jobs.ts                 digit↔job type, labels, urgency
  src/domain/phone.ts                normalisePhone, isUkMobile, isWithheld
  src/domain/postcode.ts             extractPostcode, normalisePostcode, outcodeOf
  src/domain/time.ts                 Clock, londonParts, ackPhrase, isWithinAnsweringHours, isDigestDue
  src/domain/travel.ts               travelBand
  src/providers/types.ts             Messenger, Telephony, Transcriber, TravelTime, PostcodeLookup, FileStore
  src/providers/fake/*.ts            fake implementations + sim_outbox writes
  src/providers/index.ts             getProviders()
  src/server/enquiries.ts            createOrAttachEnquiry, enrichEnquiry, sendAcknowledgement, listInbox, actions
  src/server/voice.ts                TwiML builders + voice flow handlers
  src/server/sms.ts                  handleInboundSms
  src/server/auth.ts                 login codes, sessions
  src/server/digest.ts               runDigest, runRetention
  src/server/metrics.ts              weeklyMetrics
  src/app/api/voice/*/route.ts       Twilio-shaped voice webhooks
  src/app/api/sms/incoming/route.ts
  src/app/api/cron/[job]/route.ts
  src/app/api/files/[...key]/route.ts
  src/app/(engineer)/login, inbox, inbox/[id]   Gary's PWA
  src/app/i/[token]/page.tsx          install details page
  src/app/site/[slug]/page.tsx        public website template
  src/app/admin/sim, admin/metrics    Matt-only pages
  src/middleware.ts                  host → /site/[slug] rewrite; admin basic auth
  data/travel-se12.json              fake van minutes from SE12 by outcode
  tests/**                           Vitest; tests/e2e/smoke.spec.ts (Playwright)
```

---

### Task 1: Scaffold, schema, RLS and tenant helper

**Files:**
- Create: the project scaffold (`create-next-app` with TS, Tailwind, App Router, `src/`), `src/config.ts`, `src/db/schema.ts`, `src/db/client.ts`, `src/db/migrations/0001_init.sql`, `vitest.config.ts`, `.env.example`, `.gitignore` (include `.data/`)
- Test: `tests/db/tenancy.test.ts`

**Interfaces:**
- Produces:
  - `getDb(): Promise<Db>`. Demo uses PGlite persisted at `${DATA_DIR}/pg`. Tests call `createTestDb(): Promise<Db>`, an in-memory PGlite with the migration applied.
  - `withTenant<T>(db: Db, engineerId: string, fn: (tx: Tx) => Promise<T>): Promise<T>`. Runs in a transaction with `SET LOCAL ROLE app_tenant` and `set_config('app.engineer_id', engineerId, true)`.
  - Tables:
    - `engineers` (no RLS): id uuid, slug unique, business_name, gas_safe_number, business_number unique, mobile_number, base_postcode, domain unique null, settings jsonb (`EngineerSettings`), branding jsonb, last_seen_at, created_at.
    - `enquiries` (RLS): id, engineer_id, source, job_type null, urgency int, customer_name null, customer_phone null, phone_kind ('mobile'|'landline'|'withheld'), postcode null, outcode null, area_name null, travel_minutes null, transcript null, recording_key null, install_token unique, install_answers jsonb null, photo_keys text[] default {}, status default 'open', outcome null, snoozed_until null, callback_at null, ack_sent_at null, created_at, updated_at.
    - `messages` (RLS): id, engineer_id, enquiry_id null, direction 'in'|'out', kind ('ack'|'missed_call'|'postcode_request'|'install_link'|'decline'|'digest'|'urgent_alert'|'login_code'|'customer_reply'), to_number, from_number, body, provider_sid unique null, created_at.
    - `call_logs` (RLS): id, engineer_id, enquiry_id null, call_sid unique, kind 'inbound'|'bridge', answered_live bool default false, created_at.
    - `processed_events` (no RLS): sid primary key, created_at.
    - `opt_outs` (RLS): engineer_id, phone, primary key (engineer_id, phone).
    - `login_codes` (no RLS): engineer_id, code_hash, expires_at, used bool.
    - `sim_outbox` (no RLS): id, kind 'sms'|'call', payload jsonb, created_at.
  - `EngineerSettings` type in `src/domain/types.ts`, with `DEFAULT_SETTINGS` using the values from Global Constraints. Fields:
    - `ringSeconds`, `callbackFrom` ('HH:mm'), `workdays` (0=Sun…6=Sat), `answeringHours` (`{days:number[];from:string;to:string}[]`), `digestTime`, `lastDigestAt` (ISO | null)
    - `urgentAlert` (default true), `travelBands` (`{green:20, amber:40, max:60}`), `retentionDays` (365), `templates` (`Partial<Record<TemplateKey,string>>`)
  - `Branding` type: `ownerFirstName`, `areas: string[]`, `reviews: {author:string;text:string}[]`, `logoUrl?`, `primaryColor?`.

- [ ] **Step 1: Scaffold and install deps.** The repo folder `plumbers-mate/` already holds `docs/`, so scaffold into a temp folder and move the contents up: `npx create-next-app@latest .scaffold --ts --tailwind --app --src-dir --eslint --no-turbopack --import-alias "@/*"`, then `npm i drizzle-orm @electric-sql/pglite zod jose date-fns date-fns-tz fast-xml-parser` and `npm i -D vitest drizzle-kit @playwright/test`. Expected: `npm run build` succeeds on the empty app.

- [ ] **Step 2: Write the failing tenancy test**

```ts
// tests/db/tenancy.test.ts
it('an engineer only sees their own enquiries', async () => {
  const db = await createTestDb();
  const a = await insertEngineer(db, { slug: 'a', businessNumber: '+447700900001' });
  const b = await insertEngineer(db, { slug: 'b', businessNumber: '+447700900002' });
  await withTenant(db, a.id, tx => tx.insert(enquiries).values({ engineerId: a.id, source: 'web_form', urgency: 5, phoneKind: 'mobile', installToken: 't1' }));
  await withTenant(db, b.id, tx => tx.insert(enquiries).values({ engineerId: b.id, source: 'web_form', urgency: 5, phoneKind: 'mobile', installToken: 't2' }));
  const seenByA = await withTenant(db, a.id, tx => tx.select().from(enquiries));
  expect(seenByA).toHaveLength(1);
  expect(seenByA[0].engineerId).toBe(a.id);
});
it('a tenant cannot insert a row for another engineer', async () => {
  // insert with engineerId=b inside withTenant(a) → rejects (RLS WITH CHECK)
});
```

`insertEngineer(db, partial)` is a test helper in `tests/helpers.ts`. It fills defaults and returns the row.

- [ ] **Step 3: Run it.** `npx vitest run tests/db/tenancy.test.ts`. Expected: FAIL (modules missing).

- [ ] **Step 4: Implement the schema, migration and client.** In the migration, create role `app_tenant NOLOGIN`, grant it table privileges, and `ENABLE` + `FORCE ROW LEVEL SECURITY` on the RLS tables. Use the policy `USING (engineer_id = current_setting('app.engineer_id')::uuid) WITH CHECK (same)`. The superuser bypasses RLS, which is why `withTenant` must `SET LOCAL ROLE app_tenant`. Apply migrations at startup with Drizzle's PGlite migrator.

- [ ] **Step 5: Run it.** Expected: PASS.

- [ ] **Step 6: Commit.** `git init` (first task only), `git add -A`, `git commit -m "feat: scaffold app, schema and tenant isolation"`

---

### Task 2: Pure domain rules

**Files:**
- Create: `src/domain/jobs.ts`, `src/domain/phone.ts`, `src/domain/postcode.ts`, `src/domain/time.ts`, `src/domain/travel.ts`
- Test: `tests/domain/*.test.ts`

**Interfaces:**
- Produces:
  - `jobTypeFromDigit(d: string): JobType | null`, `JOB_LABELS: Record<JobType,string>`, `urgencyOf(j: JobType | null): 1|2|3|4|5`
  - `normalisePhone(raw: string): string | null` returns E.164 for UK input like `07…`, `+44…`, `0044…`, otherwise null. `phoneKind(raw: string): 'mobile'|'landline'|'withheld'`
  - `extractPostcode(text: string): string | null`. It is tolerant of lowercase, missing or extra spaces, and the "S E 12 8 A B" pattern. It returns the normalised form `SE12 8AB`, or the outcode alone (`SE12`) if only that is present. `outcodeOf(pc: string): string`
  - `interface Clock { now(): Date }`, `systemClock`, `fixedClock(iso: string): Clock`
  - `ackPhrase(now: Date, s: EngineerSettings): string`. Returns "after 3pm today", "tomorrow after 3pm" or "on Monday after 3pm", and so on. The time is rendered from `s.callbackFrom`.
  - `isWithinAnsweringHours(now: Date, s: EngineerSettings): boolean`. `s.answeringHours` is a list of `{days: number[], from: 'HH:mm', to: 'HH:mm'}`. The default is Mon–Fri 15:00–19:00, matching the spec's private window.
  - `isDigestDue(now: Date, lastDigestAt: Date | null, s): boolean`
  - `travelBand(min: number | null, s): 'green'|'amber'|'red'|'outside'|'unknown'`

- [ ] **Step 1: Write the failing tests**

```ts
expect(jobTypeFromDigit('3')).toBe('install'); expect(jobTypeFromDigit('9')).toBeNull();
expect(urgencyOf('install')).toBe(2); expect(urgencyOf(null)).toBe(5);

expect(normalisePhone('07700 900123')).toBe('+447700900123');
expect(phoneKind('+447700900123')).toBe('mobile');
expect(phoneKind('+442083181234')).toBe('landline');
for (const w of ['anonymous', '+266696687', '', 'Restricted']) expect(phoneKind(w)).toBe('withheld');

expect(extractPostcode("hi it's Mrs Patel, se9 4ab, no heating")).toBe('SE9 4AB');
expect(extractPostcode('postcode S E 12 8 A B thanks')).toBe('SE12 8AB');
expect(extractPostcode('I live in SE12')).toBe('SE12');
expect(extractPostcode('my boiler is broken')).toBeNull();
expect(extractPostcode('call me on 07700900123')).toBeNull();

const s = DEFAULT_SETTINGS;
expect(ackPhrase(new Date('2026-07-01T13:59:00Z'), s)).toBe('after 3pm today');        // 14:59 BST Wed
expect(ackPhrase(new Date('2026-07-01T14:01:00Z'), s)).toBe('tomorrow after 3pm');     // 15:01 BST Wed
expect(ackPhrase(new Date('2026-12-04T15:30:00Z'), s)).toBe('on Monday after 3pm');    // Fri 15:30 GMT
expect(ackPhrase(new Date('2026-12-05T10:00:00Z'), s)).toBe('on Monday after 3pm');    // Sat
expect(ackPhrase(new Date('2027-03-28T10:00:00Z'), s)).toBe('tomorrow after 3pm');     // Sun, clocks change

expect(isWithinAnsweringHours(new Date('2026-12-02T10:00:00Z'), s)).toBe(false);       // Wed 10:00 council hours
expect(isWithinAnsweringHours(new Date('2026-12-02T16:00:00Z'), s)).toBe(true);
expect(isDigestDue(new Date('2026-12-02T15:00:00Z'), null, s)).toBe(true);
expect(isDigestDue(new Date('2026-12-02T15:10:00Z'), new Date('2026-12-02T15:00:00Z'), s)).toBe(false);
expect(isDigestDue(new Date('2026-12-05T15:00:00Z'), null, s)).toBe(false);            // Saturday

expect(travelBand(19, s)).toBe('green'); expect(travelBand(20, s)).toBe('amber');
expect(travelBand(41, s)).toBe('red'); expect(travelBand(61, s)).toBe('outside'); expect(travelBand(null, s)).toBe('unknown');
```

- [ ] **Step 2: Run them.** `npx vitest run tests/domain`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use `date-fns-tz` `toZonedTime(now, 'Europe/London')` for all time rules. For postcodes, run the standard UK regex over the text after collapsing single-letter and single-digit tokens separated by spaces. Ignore digit runs of 10+ (phone numbers).
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: domain rules for jobs, phones, postcodes, time and travel"`

---

### Task 3: Provider interfaces and fakes

**Files:**
- Create: `src/providers/types.ts`, `src/providers/fake/{messenger,telephony,transcriber,travel,postcodes,files}.ts`, `src/providers/index.ts`, `data/travel-se12.json`
- Test: `tests/providers/fakes.test.ts`

**Interfaces:**
- Produces (all async):
  - `Messenger.send(msg: {from: string; to: string; body: string}): Promise<{sid: string}>`. The fake writes `sim_outbox` `{kind:'sms', payload: msg}` and returns `sid: 'SMfake_<uuid>'`.
  - `Telephony.startBridgedCall(p: {engineerMobile: string; customer: string; callerId: string; enquiryId: string}): Promise<{callSid: string}>`. The fake writes `sim_outbox` `{kind:'call', payload: p}`.
  - `Transcriber.transcribe(recordingUrl: string): Promise<string | null>`. The fake reads the text saved via `fakeRecordings.put(url, text)`, which the simulator uses.
  - `TravelTime.minutesFrom(baseOutcode: string, destPostcode: string): Promise<number | null>`. The fake looks up the destination outcode in `data/travel-se12.json` (base `SE12` only, otherwise null).
  - `PostcodeLookup.lookup(pc: string): Promise<{postcode: string; outcode: string; areaName: string | null} | null>`. The fake uses the regex plus a small built-in outcode→area map (`SE9`→"Eltham", `SE12`→"Lee", `SE13`→"Lewisham", `SE3`→"Blackheath", `SE6`→"Catford", `SE10`→"Greenwich", `BR1`→"Bromley", `SE4`→"Brockley", `SE23`→"Forest Hill", `DA15`→"Sidcup"). The real postcodes.io lookup comes in the go-live plan.
  - `FileStore.put(key: string, data: Uint8Array, contentType: string): Promise<void>`, `get(key): Promise<{data: Uint8Array; contentType: string} | null>`, `delete(key)`. The fake uses the disk under `${DATA_DIR}/files`.
  - `getProviders(): Providers` reads `config.PROVIDERS` and throws on anything other than `'fake'`. `setProvidersForTest(p: Partial<Providers>)`.
- `travel-se12.json` gives rough weekday 3:30pm van minutes. It must include at least SE12:5, SE9:15, SE13:12, SE3:14, SE6:15, SE10:20, SE4:20, SE23:25, BR1:18, DA15:22, SE1:40, SW11:55, N1:60, E14:30.

- [ ] **Step 1: Write the failing tests.** Messenger.send writes one outbox row with matching to/body. `TravelTime.minutesFrom('SE12','SE9 4AB')` returns `15` and `('SE12','ZZ1 1ZZ')` returns `null`. `PostcodeLookup.lookup('se9 4ab')` returns `{postcode:'SE9 4AB', outcode:'SE9', areaName:'Eltham'}`. FileStore round-trips bytes. `getProviders()` throws when `PROVIDERS='twilio'`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the fakes.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: provider interfaces with fake implementations"`

---

### Task 4: Enquiry service (create, attach, enrich, acknowledge)

**Files:**
- Create: `src/server/enquiries.ts`, `src/server/templates.ts`
- Test: `tests/server/enquiries.test.ts`

**Interfaces:**
- Consumes: Task 1 `withTenant`, Task 2 rules, Task 3 providers.
- Produces:
  - `findEngineerByNumber(db, businessNumber: string): Promise<Engineer | null>`, `findEngineerBySlug`, `findEngineerByDomain`
  - `createOrAttachEnquiry(db, eng: Engineer, input: {source: EnquirySource; rawPhone: string; jobType?: JobType | null; customerName?: string; text?: string; postcode?: string; recordingKey?: string}, clock: Clock): Promise<{enquiry: Enquiry; created: boolean}>`. It attaches to the same phone's open enquiry if one was created in the last 24h: transcript and text are appended with a timestamp line, and job type and urgency upgrade to the more urgent. Withheld numbers always create a new enquiry.
  - `enrichEnquiry(db, eng, enquiryId): Promise<Enquiry>` sets postcode, outcode, area name and travel minutes, from the explicit postcode or `extractPostcode(transcript)`.
  - `sendCustomerSms(db, eng, enquiry, kind, body, clock): Promise<boolean>`. It returns false and sends nothing if the number isn't a mobile or is opted out. Otherwise it sends via Messenger from `eng.businessNumber` and records a `messages` row.
  - `acknowledge(db, eng, enquiry, clock): Promise<void>` sends at most one ack per phone per 24h (it checks `ack_sent_at` across that phone's enquiries). Body, by case:
    - Normal: `templates.ack` = "Thanks, {business} has your details. {first} will call you back {ackPhrase}. If you smell gas call 0800 111 999."
    - Postcode missing: also sends `templates.postcodeRequest` = "To help {first} plan his route, please reply with your postcode."
    - Install: also sends `templates.installLink` = "For a quicker quote, add a few photos of your boiler here: {APP_URL}/i/{installToken}"
  - Urgent alert: if `eng.settings.urgentAlert` and job type is `no_heat`, SMS `eng.mobileNumber`: "URGENT no heat: {name or number}, {outcode or 'postcode ?'}. {APP_URL}/inbox/{id}"
  - `markEventProcessed(db, sid: string): Promise<boolean>` returns false if already seen. It is used by every webhook.

- [ ] **Step 1: Write the failing tests**

```ts
it('creates, enriches and acknowledges a mobile caller', ...)
  // createOrAttach(source 'call', '07700900123', jobType 'no_heat', text 'Mrs Patel SE9 4AB no heating') at Wed 10:00 London
  // → enquiry urgency 1, postcode 'SE9 4AB', areaName 'Eltham', travelMinutes 15
  // → outbox: ack containing 'after 3pm today' to +447700900123; urgent alert to Gary's mobile
it('second contact within 24h attaches and does not re-ack', ...)
  // same phone again 2h later, jobType 'install' → created false, same id, urgency stays 1, outbox ack count still 1
it('withheld caller creates an enquiry with no SMS', ...)
  // rawPhone 'anonymous' → phoneKind 'withheld', customerPhone null, outbox has no sms to customer
it('landline caller gets no SMS', ...)
it('missing postcode triggers a postcode request; install triggers the photo link', ...)
it('markEventProcessed is idempotent', ...)  // true then false for 'CA123'
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Templates use `{business}` and `{first}` (the first word of the business name's owner, from `branding.ownerFirstName`, default "Gary" in seed) and are overridable through `eng.settings.templates`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: enquiry creation, enrichment and acknowledgements"`

---

### Task 5: Voice webhooks (Twilio-shaped TwiML)

**Files:**
- Create: `src/server/voice.ts`, `src/app/api/voice/{incoming,screen,screen-result,after-dial,menu,recording,status,bridge-answer}/route.ts`
- Test: `tests/server/voice.test.ts`

**Interfaces:**
- Consumes: Task 4.
- Produces: each route accepts `application/x-www-form-urlencoded` Twilio params and returns `text/xml` TwiML. Handlers are exported from `voice.ts` as `(db, form: URLSearchParams, clock) => Promise<string>` so they can be tested without HTTP.
- The flow:
  1. `incoming` (`From`, `To`, `CallSid`) logs `call_logs` inbound. If within answering hours: `<Dial timeout="{ringSeconds}" action="/api/voice/after-dial"><Number url="/api/voice/screen">{mobile}</Number></Dial>`. Otherwise it goes straight to the menu TwiML.
  2. `screen` returns `<Gather numDigits="1" timeout="5" action="/api/voice/screen-result"><Say>{business} enquiry, press any key to take it.</Say></Gather><Hangup/>`.
  3. `screen-result` returns empty `<Response/>` (the call connects) and marks `answered_live=true`.
  4. `after-dial` (`DialCallStatus`): if `completed` and answered live → `<Hangup/>`; otherwise the menu.
  5. The menu is `<Gather numDigits="1" action="/api/voice/menu"><Say>` with the exact menu copy from the spec, followed by a fallback `<Redirect>` to the menu once, then the record step with job type null.
  6. `menu` (`Digits`) returns `<Say>Your message will be recorded. Please say your name, your postcode, and briefly what's wrong, after the tone.</Say><Record maxLength="120" action="/api/voice/recording?job={jobType}" />`.
  7. `recording` (`RecordingSid`, `RecordingUrl`, `From`, `To`) is idempotent on `RecordingSid`. It calls transcribe → createOrAttach(source `call`) → enrich → acknowledge, then returns `<Say>Thanks, {first} will call you back {ackPhrase}. Goodbye.</Say><Hangup/>`.
  8. `status` (`CallStatus=completed`, `CallSid`): if no enquiry was created for this call and it wasn't answered live → createOrAttach(source `missed_call`) and send the `missed_call` SMS: "Sorry we missed you – reply with your name, postcode and what you need, or {first} will call you back {ackPhrase}." It is idempotent on `status:{CallSid}`.
  9. `bridge-answer?enquiry={id}` returns `<Dial callerId="{businessNumber}"><Number>{customer}</Number></Dial>` and sets `callback_at`.

- [ ] **Step 1: Write the failing tests.**
  - Call at Wed 10:00 London → TwiML contains `<Gather` and "0800 111 999" (no Dial).
  - Call at Wed 16:00 London → contains `<Dial` with Gary's mobile.
  - `menu` Digits=3 → Record action contains `job=install`.
  - `recording` twice with the same RecordingSid → one enquiry, one ack.
  - `status` after a hang-up with no recording → a `missed_call` enquiry plus the SMS.
  - `status` after a successful recording → no second enquiry.
  - `incoming` with `From=anonymous` then `status` → enquiry created, no SMS.
  - Unknown `To` number → `<Say>This number is not in service.</Say><Hangup/>`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Build TwiML with a tiny escaped-string builder in `voice.ts` (no Twilio SDK yet). Routes are thin wrappers.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: voice webhooks with ring-through, menu, voicemail and missed calls"`

---

### Task 6: Inbound SMS

**Files:**
- Create: `src/server/sms.ts`, `src/app/api/sms/incoming/route.ts`
- Test: `tests/server/sms.test.ts`

**Interfaces:**
- Produces: `handleInboundSms(db, form: URLSearchParams /* From, To, Body, MessageSid */, clock): Promise<string /* empty TwiML <Response/> */>`
- Rules:
  - Idempotent on MessageSid.
  - Record the `messages` row (direction `in`, kind `customer_reply`).
  - Body `STOP` / `STOPALL` / `UNSUBSCRIBE` (case-insensitive, trimmed) → insert `opt_outs` and send nothing.
  - Otherwise attach to that phone's open enquiry from the last 24h, or create one with source `sms`. Append the body to the transcript. If the enquiry had no postcode, re-run enrich.
  - Acknowledge only if newly created.

- [ ] **Step 1: Write the failing tests.**
  - A postcode reply "SE3 7AA" to an enquiry missing its postcode → that enquiry gets postcode, areaName 'Blackheath' and travel 14; no new enquiry.
  - A new number texting → a new `sms` enquiry plus an ack.
  - STOP → opt-out row; a later `sendCustomerSms` returns false.
  - The same MessageSid twice → one message row.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: inbound SMS replies, postcode matching and opt-out"`

---

### Task 7: Phone simulator and outbox (admin)

**Files:**
- Create: `src/app/admin/sim/page.tsx`, `src/app/admin/sim/actions.ts`, `src/lib/twiml-read.ts`, `src/middleware.ts` (admin basic auth part)
- Test: `tests/lib/twiml-read.test.ts`

**Interfaces:**
- Consumes: Task 5 handlers (called via `fetch` to the real routes so the HTTP path is exercised), Task 6.
- Produces:
  - `readTwiml(xml: string): SimStep[]`, where `SimStep` = `{type:'say', text} | {type:'gather', action, numDigits} | {type:'record', action} | {type:'dial', number, action, screenUrl} | {type:'redirect', url} | {type:'hangup'}`
  - The simulator page:
    - Pick an engineer, a caller number (presets: a mobile, a landline, withheld) and a time override (`?now=` ISO, passed to routes as the `x-sim-now` header, which the fake clock honours only when `PROVIDERS=fake`).
    - "Call" posts to `incoming` and renders the steps:
      - `say` → shown as text.
      - `gather` → digit buttons.
      - `record` → a textarea "What the caller says". On submit it stores the text with `fakeRecordings.put` under a fake RecordingUrl and posts `recording`.
      - `dial` → "Gary's phone ringing: [Accept] [Ignore]". Accept calls the screen flow, then `after-dial` with `completed`. Ignore → `after-dial` with `no-answer`.
      - "Hang up" at any point posts `status`.
    - An "Inbound SMS" form.
    - "Run 3pm digest now" (Task 11).
    - **Outbox:** a live list of `sim_outbox` rows, newest first, showing to/body or the bridged call (with an "Answer as Gary" button that posts `bridge-answer`).
  - `/admin/*` is protected by HTTP basic auth against `ADMIN_PASSWORD`.

- [ ] **Step 1: Write the failing test.** `readTwiml` on the menu TwiML from Task 5 returns `[say, gather(action '/api/voice/menu', numDigits 1), …]`. On `<Dial><Number url=…>` it returns a dial step with screenUrl.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement `readTwiml` and the page.** Server actions call the routes with `fetch(APP_URL + path, {method:'POST', body: URLSearchParams})`. Sim CallSids are `CAsim_<uuid>`.
- [ ] **Step 4: Run it.** Expected: PASS. Then manually: `npm run dev`, open `/admin/sim`, call at 10:00, press 1, say "Mrs Patel SE9 4AB no heating". The outbox shows the ack and the urgent alert.
- [ ] **Step 5: Commit.** `git commit -am "feat: admin phone simulator and outbox"`

---

### Task 8: Engineer login and inbox

**Files:**
- Create: `src/server/auth.ts`, `src/app/(engineer)/login/page.tsx`, `src/app/(engineer)/inbox/page.tsx`, `src/app/(engineer)/inbox/[id]/page.tsx`, `src/app/(engineer)/inbox/actions.ts`, `public/manifest.webmanifest`, icons
- Modify: `src/server/enquiries.ts` (add list and actions)
- Test: `tests/server/auth.test.ts`, `tests/server/inbox.test.ts`

**Interfaces:**
- Produces:
  - `requestLoginCode(db, mobileNumber: string, clock): Promise<void>` sends a 6-digit code to the engineer's mobile via Messenger (kind `login_code`), valid 10 minutes, stored hashed. Unknown numbers do nothing silently.
  - `verifyLoginCode(db, mobile, code, clock): Promise<string | null>` returns a session JWT (`jose`, HS256, `SESSION_SECRET`, 30 days, `sub` = engineerId). Codes are single use.
  - `getSessionEngineer(): Promise<Engineer | null>` reads the cookie in server components.
  - `listInbox(db, engId, clock): Promise<InboxRow[]>` returns status `open`, plus `snoozed` whose `snoozed_until <= now`. Sort: created after `last_seen_at` first; then urgency ascending; then travel minutes ascending (nulls last); then created_at descending. `InboxRow` = `{id, isNew, jobType, jobLabel, urgency, outcode, areaName, travelMinutes, band, name, phoneKind, createdAt, hasRecording, hasTranscript, photoCount, postcodeMissing}`.
  - `markSeen(db, engId, clock)` sets `last_seen_at` once the list has rendered.
  - Actions:
    - `closeEnquiry(id, outcome?: Outcome)`.
    - `declineEnquiry(id)` sends `templates.decline` ("Sorry, {first} isn't able to help with this one. Thanks for getting in touch.") if the customer is on a mobile, then sets status `declined`.
    - `snoozeEnquiry(id)` sets `snoozed_until` to the next workday at `callbackFrom` (London).
    - `callBack(id)` calls `Telephony.startBridgedCall` and shows "Your phone will ring – answer to connect". For a withheld number the button is disabled.
- UI:
  - The list rows follow the spec's row contents. Urgency colour is a left border; the travel band is a pill ("15 min" green/amber/red, "Outside area", or "?").
  - The detail page has an audio player (the file served from `/api/files/[...key]`, auth-checked to the owning engineer), transcript, install answers, photo grid, and big buttons: Call back, Done ▾ (won/lost/not suitable), Decline, Snooze.
  - Mobile-first, thumb-sized targets (min 48px), installable PWA manifest named "{business} Inbox".

- [ ] **Step 1: Write the failing tests.**
  - The code flow: a wrong code returns null, the right code returns a token, reuse returns null, and an expired code (11 minutes) returns null.
  - `listInbox` ordering with fixtures: a new install at 30 min, an old no_heat at 15 min, an old service at 5 min, an old no_heat with null travel. Expected order: new install, old no_heat 15, old no_heat null, old service.
  - Decline for a landline sends no SMS but still sets declined.
  - Snooze on Friday 16:00 → `snoozed_until` Monday 15:00 London.
  - `callBack` on a withheld enquiry throws.
  - The files route returns 404 for another engineer's key.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Follow `website-design` skill guidance for styling, kept simple.
- [ ] **Step 4: Run them.** Expected: PASS. Manual: log in as Gary (the code appears in the sim outbox), see the seeded list on a phone-width viewport, call back, and the outbox shows the bridged call.
- [ ] **Step 5: Commit.** `git commit -am "feat: engineer login and mobile inbox with actions"`

---

### Task 9: Install details page

**Files:**
- Create: `src/app/i/[token]/page.tsx`, `src/app/i/[token]/actions.ts`, `src/server/install.ts`
- Test: `tests/server/install.test.ts`

**Interfaces:**
- Produces: `saveInstallDetails(db, token: string, answers: InstallAnswers, photos: {name: string; type: string; data: Uint8Array}[]): Promise<void>`
  - `InstallAnswers` (Zod):
    - `propertyType`: 'house'|'flat'|'bungalow'|'other'
    - `bedrooms`: 1–10
    - `bathrooms`: 1–6
    - `boilerType`: 'combi'|'system'|'regular'|'not_sure'
    - `boilerLocation`: string ≤ 100
    - `timescale`: 'asap'|'within_month'|'1_3_months'|'just_looking'
  - Up to 6 photos in total across submissions; image/* only; ≤ 10 MB each. Keys are `{engineerId}/{enquiryId}/{uuid}.{ext}`. It looks the token up without a session (the token is the credential).
- The page is branded with the engineer's name. It has labelled photo slots: "Your boiler", "Label on the boiler", "Flue outside", "Gas meter", plus 2 extra. It shows a thank-you state, and re-opening the link shows what's already sent.

- [ ] **Step 1: Write the failing tests.** Valid answers and 2 photos → the enquiry has the answers and 2 photo keys. A 7th photo is rejected with a message. A non-image is rejected. An unknown token throws `NotFound`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: install details and photo upload page"`

---

### Task 10: Public engineer website and enquiry form

**Files:**
- Create: `src/app/site/[slug]/page.tsx`, `src/app/site/[slug]/actions.ts`, `src/app/site/[slug]/privacy/page.tsx`, `src/components/site/*`
- Modify: `src/middleware.ts` (host rewrite)
- Test: `tests/server/webform.test.ts`, `tests/app/site-jsonld.test.ts`

**Interfaces:**
- Consumes: Task 4, Task 9 (`saveInstallDetails` reused for inline install answers).
- Produces:
  - `submitWebEnquiry(db, eng, input: {name: string; phone: string; postcode: string; jobType: JobType; message?: string; install?: InstallAnswers; photos?: Photo[]; website?: string /* honeypot */}, clock): Promise<{ok: true} | {ok: false; errors: Record<string,string>}>`. It validates with Zod. The phone must normalise to UK; the postcode must pass `extractPostcode`. A filled honeypot returns ok without saving. It creates a `web_form` enquiry, enriches it and acknowledges it.
  - `buildLocalBusinessJsonLd(eng): object` returns `@type: 'Plumber'`, name, telephone (business number), areaServed (from `branding.areas`), url.
  - Middleware: if the Host matches an engineer `domain`, rewrite to `/site/{slug}`. Demo uses `/site/gary-gas` directly.
- Page sections:
  - Hero: business name, "Gas Safe registered · No. {gasSafeNumber}", tap-to-call button.
  - The gas emergency line.
  - Services, with boiler installs prominent.
  - Areas.
  - The callback promise: "Working on a job? Leave a message and {first} will call you back after 3pm."
  - Reviews (from `branding.reviews`).
  - The enquiry form: choosing `install` reveals the install fields inline.
  - Privacy link and footer.
- No WhatsApp. Keep it under about 100KB JS (a server component, with the form as the only client island).

- [ ] **Step 1: Write the failing tests.**
  - A valid submission creates a `web_form` enquiry with postcode and travel, plus an ack in the outbox.
  - A bad phone gives `errors.phone`.
  - A missing postcode gives `errors.postcode`.
  - A filled honeypot creates no enquiry.
  - The JSON-LD has `@type` 'Plumber' and the business telephone.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use the `website-design:landing-page` skill for layout. Content comes only from engineer settings and branding (nothing Gary-specific hard-coded).
- [ ] **Step 4: Run them.** Expected: PASS. Manual: `/site/gary-gas` at 375px width, submit an install enquiry, and it appears in the inbox.
- [ ] **Step 5: Commit.** `git commit -am "feat: engineer website template with enquiry form"`

---

### Task 11: Digest, urgent alerts, retention and pilot metrics

**Files:**
- Create: `src/server/digest.ts`, `src/server/metrics.ts`, `src/app/api/cron/[job]/route.ts`, `src/app/admin/metrics/page.tsx`
- Test: `tests/server/digest.test.ts`, `tests/server/metrics.test.ts`

**Interfaces:**
- Produces:
  - `runDigest(db, clock): Promise<number /* digests sent */>`. For each engineer where `isDigestDue(now, settings.lastDigestAt, settings)`, count enquiries created since the last digest that are still open. If the count is > 0, SMS the engineer: "{business}: {n} new enquiries ({k} no heat, {m} install). {APP_URL}/inbox". Omit zero-count parts. Store `lastDigestAt` in settings, even when the count is 0.
  - `runRetention(db, clock): Promise<number>` deletes recording and photo files and clears their keys on enquiries older than `settings.retentionDays`.
  - `/api/cron/digest` and `/api/cron/retention` require header `authorization: Bearer ${CRON_SECRET}`. They are designed for a 5-minute cron later. The sim has buttons.
  - `weeklyMetrics(db, engId, from: Date, to: Date): Promise<{bySource: Record<EnquirySource,number>; byJobType: Record<string,number>; callsLive: number; callsCaptured: number; medianMinutesToCallback: number | null; won: number; installs: number; declinedOutsideArea: number}>`. `declinedOutsideArea` counts declined enquiries whose band is red or outside.
  - `/admin/metrics` shows the last 7 days per engineer as a simple table.

- [ ] **Step 1: Write the failing tests.**
  - Wed 15:00 London with 3 open new enquiries (1 no_heat, 1 install) → one SMS "Gary Gas: 3 new enquiries (1 no heat, 1 install)…".
  - Running again at 15:05 → 0 sent.
  - Saturday 15:00 → 0 sent.
  - BST: `2026-07-01T14:00:00Z` counts as 15:00 → sent.
  - Retention removes a 366-day-old recording file and keeps a 364-day-old one.
  - Metrics fixture → the expected counts and median.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: 3pm digest, retention and pilot metrics"`

---

### Task 12: Demo seed, README and smoke test

**Files:**
- Create: `src/db/seed.ts`, `README.md`, `tests/e2e/smoke.spec.ts`, `playwright.config.ts`
- Modify: `package.json` scripts: `dev`, `seed` (`tsx src/db/seed.ts`), `test` (`vitest run`), `e2e` (`playwright test`), `demo:reset` (delete `.data` and reseed)

**Interfaces:**
- Seed:
  - The engineer "Gary Gas": slug `gary-gas`, business number `+447700900100`, mobile `+447700900200`, base `SE12 8AA`, gas safe number `000000` (placeholder, clearly marked), `branding.ownerFirstName` "Gary", areas [Lee, Lewisham, Hither Green, Blackheath, Eltham, Grove Park, Catford, Bromley], 2 placeholder reviews labelled "Sample review".
  - A second engineer "Demo Heating" (slug `demo-heating`, base SE12) to prove multi-tenancy.
  - 6 sample Gary enquiries across all job types, sources and bands, including one install with answers and one postcode-missing.
  - All numbers are from the Ofcom drama range 07700 900xxx.

- [ ] **Step 1: Write the failing smoke test.** With Playwright at 390×844, run this full flow:
  1. Open `/admin/sim` (basic auth).
  2. Call as `07700900555` at Wed 10:00; press 3; say "Tom Reed SE3 7AA new combi please"; hang up.
  3. The outbox shows the ack and the install link.
  4. Open the install link and submit answers.
  5. Log in at `/login` with Gary's mobile, using the code read from the outbox.
  6. The inbox shows "New boiler / boiler quote · SE3 Blackheath · 14 min".
  7. Tap it, then tap Call back. The outbox shows the bridged call.
- [ ] **Step 2: Run it.** `npm run demo:reset && npm run e2e`. Expected: FAIL until the seed and scripts exist.
- [ ] **Step 3: Implement the seed, scripts and README.** The README covers: what it is, `npm i && npm run demo:reset && npm run dev`, the URLs (`/site/gary-gas`, `/admin/sim`, `/login`, `/admin/metrics`), how to show Gary on his phone (same Wi-Fi, `npm run dev -- -H 0.0.0.0`), and what is fake. Link to the spec.
- [ ] **Step 4: Run all tests.** `npm test && npm run e2e`. Expected: all pass. `npm run build` succeeds.
- [ ] **Step 5: Commit.** `git commit -am "feat: demo seed, README and end-to-end smoke test"`
