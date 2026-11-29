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

### A1 · Safety first in the inbox order
**Flag:** none (fixes the `bigJobAlert` ordering)
**Why:** big jobs currently sit above vulnerable customers with no heat. A boiler quote must never push an elderly person with no heating down the list.
**Done when:**
- Inbox order: gas smell → vulnerable or no-heat → big job → everything else (then the existing tie-breaks).
- With `bigJobAlert` off, the order is exactly as it was before big jobs existed.
- The "Big job" badge uses a Lucide icon (e.g. `PoundSterling` or `Flame`), not an emoji, per DESIGN.md.
- Tests cover the order with the flag on and off.
**Touches:** `src/server/inbox.ts`, `src/components/inbox/bits.tsx`

### B1 · Ask for a Google review after a job
**Flag:** `reviewRequest`
**What Gary gets:** when he taps **Done** on a job (not "Not for me"), the customer gets one friendly text asking for a Google review.
**Done when:**
- New setting in Hours → Custom: "Google review link" (blank by default; nothing is sent while it's blank).
- Text, sent the next morning at 10:00 London time (assumed – not straight away, so it doesn't land while Gary's still on the drive): `Thanks for choosing {business}. If you've a minute, a quick Google review really helps a local engineer: {link}`
- One per customer phone number, ever. Never to anyone who texted STOP. Never for declined jobs. Never for withheld numbers.
- Sent by the existing cron (`/api/cron/[job]`) as a new job, idempotent.
- Simulator shows it; a journey in `scripts/uat-journeys/review-request.cjs`.
**Touches:** inbox Done action, `src/server/` (new reviews module), settings form, cron route, migration `0007` if a table is needed.

### C1 · Book it: turn an enquiry into a booked job
**Flag:** `bookIt`
**What Gary gets:** on an enquiry, a big **Book it** button → pick a day (next 14 days, UK format) and a slot → the customer gets a confirmation text.
**Done when:**
- Slots (assumed): **Morning 8–12**, **Afternoon 12–5**, **Evening 5–8**, or **Exact time** (15-minute steps). Default length by job type (assumed): service or certificate 1 hour, breakdown 1½ hours, plumbing 1 hour, install a full day.
- New `bookings` table (migration `0007_bookings.sql` or the next free number): engineer, enquiry, date, slot, start/end (Europe/London), status (`booked`/`cancelled`/`done`), created/updated. Row-level security like `enquiries`.
- Customer text: `{business}: you're booked for {day} {slot}. Gary will text when he's on his way. Reply here if you need to change it.` (no text for withheld numbers or STOP).
- Booking shows on the enquiry ("Booked: Tue 3 Dec, morning") with **Change** and **Cancel** (cancel texts the customer a short apology).
- The enquiry leaves the open inbox list once booked (it's no longer waiting for a call back) and appears in C2's list.
- Tests: times across the clock change, cancelled bookings, flag off = no button and no table use.
**Touches:** enquiry detail page, new `src/server/bookings.ts`, schema + migration.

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
