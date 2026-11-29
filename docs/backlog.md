# Backlog

**How it works**
- Every job has an ID (e.g. `B1`). Builders put it at the start of their branch name: `agent/B1-review-request`.
- A builder takes the first job under **Ready** that (a) has no open or merged pull request whose branch starts with `agent/<ID>-`, and (b) whose **Needs** are already merged. Several builders can run at once on different jobs.
- Builders don't edit this file. Matt (or the planner, weekly) moves merged jobs to **Done**.
- Every feature is built behind its feature flag: on in the demo, off for real engineers until Matt switches it on at `/admin/features`.
- **Assumed** = a sensible default because Gary hasn't answered yet. Build it that way, keep it easy to change, and mention it in the PR.
- **Touches** = the main areas a job changes, so parallel builders can pick jobs that don't overlap.
- Database changes: use the next migration number with a descriptive name (`0007_bookings.sql`). Two PRs using the same number is fine as long as the names differ (they're applied by name, in order). Never edit a migration that's already merged.

Theme: **never miss a big job, and get paid without the paperwork.** Gary hates complexity: fewest taps, big buttons, plain words.

---

## Ready

### B2 · Website quick fixes
**Flag:** none (visual fixes to the existing site)
**Done when:**
- Proper favicon (flame, orange on navy, from DESIGN.md) replaces the framework default; Apple touch icon too.
- Social preview card (Open Graph title, description and a generated image) so shared links on WhatsApp/Facebook show a picture.
- "Check it on the Gas Safe Register" links to https://www.gassaferegister.co.uk/ (opens in a new tab).
- Desktop "Meet Gary": Areas sits beside the Meet Gary text, with no big empty gap.
- Area tags look like plain tags, not buttons; the base area says "Based here" in text, not just colour.
- Screenshots at 375px and 1440px in the PR.
**Touches:** `src/app/site/`, `src/app/layout.tsx`, `public/`

### E1 · "Seen before" note for repeat customers
**Flag:** `repeatCustomer`
**What Gary gets:** when someone who's contacted him before gets in touch again, the inbox row and enquiry show "Seen before · 2 jobs · last: service, Mar 2026".
**Done when:**
- Matches on the customer's phone number within the same engineer only (never across engineers).
- Shows the last job's type and month, and a link to it.
- Withheld numbers never match.
- Tests include another engineer's customer with the same number (must not show).
**Touches:** `src/server/inbox.ts`, enquiry detail page.

### H1 · Check that calls and texts really come from the phone company
**Flag:** none – always on when real phone providers are used (`PROVIDERS` is not `fake`)
**Why:** must-do before any real phone number. Anyone can post fake calls/texts to our webhook addresses.
**Done when:**
- Every request to `/api/voice/*` and `/api/sms/*` is checked with Twilio's `X-Twilio-Signature` (HMAC-SHA1 of the full public URL + sorted POST params, using `TWILIO_AUTH_TOKEN`), compared in constant time. Bad or missing signature → 403, nothing recorded.
- The URL used is the public one (`APP_URL`, honouring `X-Forwarded-Proto`/host on Render), so real requests aren't wrongly rejected.
- Demo mode (`PROVIDERS=fake`) and the simulator are unaffected.
- Tests with Twilio's published example signature, a tampered parameter, a missing header, and the Render proxy URL case.
- `TWILIO_AUTH_TOKEN` listed in `.env.example` (no real value anywhere).
**Touches:** `src/app/api/voice`, `src/app/api/sms`, new `src/lib/twilio-signature.ts`, `src/config.ts`

### D1 · Price it: a simple quote
**Flag:** `quotes`
**What Gary gets:** on an enquiry, **Price it** → add a few lines (description + amount, e.g. "New Worcester 4000 combi fitted – £2,450") → total → **Send quote** texts the customer a link.
**Done when:**
- New `quotes` + `quote_lines` tables (next free migration number); amounts stored in pence; VAT switch per engineer in settings, **off by default** (assumed – most one-man bands aren't VAT registered). When on, show net, VAT 20% and total.
- Customer link page (`/q/<token>`, unguessable token like the install link): Gary's branding, the lines, total, valid for 30 days (assumed), and a big **Accept quote** button.
- Accepting texts Gary: `QUOTE ACCEPTED: {name}, {total}. {link}` and marks the quote accepted. One acceptance only.
- Gary sees the quote status on the enquiry (Sent / Accepted / Expired).
- Tests: money maths in pence, VAT on/off, token can't be guessed or reused across engineers, flag off.
**Touches:** enquiry detail page, new `src/server/quotes.ts`, new `/q/[token]` page, schema + migration.

### B3 · "How did you hear about Gary?"
**Flag:** `heardAbout`
**Done when:** the website form has an optional "How did you hear about us?" (Google, Recommendation, Saw the van, Facebook/Nextdoor, Other); the answer shows on the enquiry; `/admin/metrics` counts them for the last 7 days.
**Touches:** website enquiry form, `src/server/webform.ts`, metrics page, migration if a column is needed.

### F1 · WhatsApp in the simulator (fake provider only)
**Flag:** `whatsapp`
**Done when:** the simulator can send a WhatsApp message (text, optional photo) as a customer; it becomes an enquiry like a text message, labelled "WhatsApp", with photos attached; replies show as WhatsApp in the outbox. No real WhatsApp/Meta connection.
**Touches:** `src/app/admin/sim`, `src/server/sim.ts`, providers (fake), inbox labels.

---

## Ready once its "Needs" are merged

### C2 · This week's jobs
**Flag:** `bookIt` · **Needs:** C1
**What Gary gets:** a **Jobs** tab next to the inbox: today and the rest of the week, grouped by day, each row showing time/slot, who, what, area and travel minutes, tap to open.
**Done when:** list is ordered by start time; cancelled jobs hidden; past days hidden; empty state "Nothing booked yet"; works one-handed at 375px.

### C3 · Reminder the day before
**Flag:** `bookIt` · **Needs:** C1
**Done when:** at 18:00 London time the day before, each booked customer gets `Reminder: {business} is booked for tomorrow {slot}. Reply here if you need to change it.` Once per booking; not for cancelled bookings, STOP or withheld numbers; runs from the existing cron.

### C4 · "On my way" in one tap
**Flag:** `onMyWay` · **Needs:** C1
**Done when:** a big **On my way** button on today's bookings texts `Gary's on his way – about {N} minutes.` using the travel provider from his base postcode (assumed start point; Gary hasn't confirmed). One text per booking per day; the button then shows "Sent 10:42".

### C5 · Bookings in Gary's phone calendar
**Flag:** `calendarFeed` · **Needs:** C1
**What Gary gets:** a private calendar link (settings → "Add to my phone calendar") that his iPhone/Google calendar subscribes to, so booked jobs appear alongside everything else. No calendar logins.
**Done when:** `/cal/<secret>.ics` serves an iCalendar feed of upcoming bookings (summary = job + area, location = postcode, notes = link to the enquiry; no customer phone numbers in the feed); secret can be reset; correct Europe/London times including the clock change; tests validate the .ics output.

### C6 · Today's jobs in a sensible order
**Flag:** `dayPlan` · **Needs:** C2
**Done when:** on the Jobs tab, today's slot-based bookings are suggested in an order that cuts driving (nearest-next from his base using the travel provider; exact-time bookings stay fixed); shows total driving minutes. A map comes later.

### D2 · Invoice from a job
**Flag:** `invoices` · **Needs:** D1
**Done when:** **Invoice** on an enquiry (pre-filled from an accepted quote, editable) → invoice number (per-engineer sequence, e.g. `GG-0001`), date, lines, VAT if on, payment details from settings (bank name, sort code, account – shown only on the invoice page) → customer link page `/inv/<token>` with a **Download PDF** → text the link. Status: Sent / Paid; **Mark paid** button.

### D3 · Pay by card link
**Flag:** `payLink` · **Needs:** D2
**Done when:** the invoice page has **Pay by card** via a new `payments` provider with a fake implementation shaped like Stripe Checkout (demo only: a fake card page that marks it paid). Paying texts Gary `PAID: {name}, {total}`. No real payments.

### D4 · Friendly chasers for unpaid invoices
**Flag:** `invoiceChasers` · **Needs:** D2
**Done when:** unpaid invoices get one polite text at 7 days and one at 14 days (`Just a reminder about invoice {number} for {total}: {link}. Ignore if you've already paid – thanks!`), stopped by payment, STOP, or Gary tapping **Stop reminders**; runs from cron; never more than two.

### D5 · Export for the accountant
**Flag:** `invoices` · **Needs:** D2
**Done when:** settings → **Download invoices (CSV)** for a date range: number, date, customer, net, VAT, total, paid date. Opens cleanly in Excel/Numbers.

### B4 · Service and certificate reminders (repeat work)
**Flag:** `serviceReminders` · **Needs:** C1
**What Gary gets:** customers whose service or landlord certificate job was marked Done get a text 11 months later: `Hi, it's {business}. Your boiler service is due next month – reply YES and Gary will be in touch to book.` A YES creates a new enquiry marked "Repeat – service due".
**Done when:** once per job; not to STOP or withheld numbers; settings switch to turn off; cron-driven; tests across month ends and leap years.

---

## Later – low priority (builders: don't pick these yet)
Matt moves a job up to **Ready** when its time comes. Go-live hardening (S) must be done **before any real customer data**; admin (K) is for when more engineers sign up.

### S · Go-live hardening
- **S1 · Managed database** – move from PGlite on the Render disk to managed Postgres (Supabase, Render Postgres or Neon), keeping row-level security and migrations; one-off copy of existing data; app can then run more than one copy. *Touches:* `src/db/`, config, render.yaml.
- **S2 · File storage** – recordings and photos move from the disk to object storage (S3-compatible: Supabase Storage / R2), behind the existing files provider. *Touches:* `src/providers/` (files).
- **S3 · Backups** – daily database backups, kept 30 days, plus a written and tested restore (`docs/runbook.md`). *Needs:* S1.
- **S4 · Rate limits and spend caps** – limits on the website form, inbound texts and outgoing texts per number and per engineer (e.g. max 5 enquiries per phone/IP per hour, daily outgoing text cap per engineer, alert Matt when hit); honeypot field on the form. *Touches:* `src/server/webform.ts`, `src/server/sms.ts`, `src/server/enquiries.ts`.
- **S5 · Security headers** – Content-Security-Policy, HSTS, X-Frame-Options/frame-ancestors, Referrer-Policy, Permissions-Policy on every page; tests that check them. *Touches:* `next.config.ts` / middleware.
- **S6 · Error tracking and uptime** – Sentry (or similar) for server and browser errors with personal data scrubbed; uptime monitor on `/api/health`; alerts to Matt. *Touches:* app setup, `docs/runbook.md`.
- **S7 · Real timers** – Render cron jobs for the 3pm summary, review texts, reminders and retention, calling `/api/cron/[job]` with `CRON_SECRET`; documented in render.yaml. *Touches:* render.yaml, docs.
- **S8 · Dependency updates** – Dependabot for npm and GitHub Actions, weekly, grouped minor updates. *Touches:* `.github/dependabot.yml` (Matt adds – agents can't edit `.github`).
- **S9 · Data protection pack** – finished privacy notice, data-processing agreement template for engineers, records of processing, subject-access export and delete (see K5). Matt also: ICO registration, legal check. *Touches:* docs, site privacy page.
- Also before go-live: **H1** (Twilio signature check) in Ready, and Twilio spend cap (Matt).

### K · Running the business (admin)
- **K1 · Admin accounts** – proper admin login (email + password + authenticator-app two-factor), replacing the shared admin password; room for a second admin; sessions expire; failed-login limits. *Needs:* nothing. *Touches:* `src/app/admin`, `src/lib/admin-auth.ts`, middleware, migration.
- **K2 · Engineer sign-up** – public sign-up page: name, business name, Gas Safe number, mobile, area, base postcode → engineer in "Waiting for approval"; Matt gets a text. *Needs:* K1. *Flag:* `signups`.
- **K3 · Sign-up queue** – `/admin/signups`: each sign-up with a link to check the Gas Safe number on the official register; **Approve** (sends their login) / **Decline** (friendly text). *Needs:* K2.
- **K4 · Engineers list** – `/admin/engineers`: status (trial / active / paused / cancelled), signed up, last active, enquiries this week, big jobs caught, features on; search and filter. *Needs:* K1.
- **K5 · Engineer page** – one engineer: details, usage, feature switches (moves `/admin/features` here), **Pause / Reactivate**, **Export their data**, **Delete their data**; every admin action written to an audit log. No "log in as" (privacy). *Needs:* K4.
- **K6 · Setting up a new engineer** – per-engineer checklist: number set up, divert tested, website live, Google review link added; shows who's stuck. *Needs:* K5 and the go-live phone work.
- **K7 · Billing status** – plan, founding/standard price, paid/overdue from Stripe; overdue flagged, never cut off automatically. *Needs:* Stripe decision.

## Needs a decision from Matt (or Gary)
- **Trade packs** – move gas-specific job types, flags and badges into per-trade settings. Waits until the name and second trade are decided.
- **Real phone provider go-live** – Twilio number + call divert vs WhatsApp; needs Gary's answers (mobile network, happy to divert?). H1 can be built now.
- **Scrap log** (`scrapLog`) – record scrap weight and amount paid against a job. Low priority until invoices exist.
- **Stock (Phase 3)** – van stock list, parts used on jobs, reorder suggestions. After invoices.

## In review
(Open pull requests are the source of truth: see GitHub → Pull requests.)

## Done
- Phase 1 enquiry capture, working hours, voicemail reader, simplification quick wins, demo week of 30 example enquiries, one-engineer demo, CI checks, feature flags, agents in GitHub.
- **Big job alert** (`bigJobAlert`) – PR #5.
- **A1** Safety-first inbox order – PR #10.
- **B1** Google review request (`reviewRequest`) – PR #9. Go-live needs a daily cron calling `/api/cron/reviews` (see S7).
- **C1** Book it (`bookIt`) – PR #8.
- Questions & ideas page for Gary (`feedback`) – PR #7.
