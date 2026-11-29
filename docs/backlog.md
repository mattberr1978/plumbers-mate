# Backlog

The builder takes the top job under **Ready**. Matt reorders this list and moves jobs between sections.
Every feature is built behind its feature flag (named on each job), on in the demo and off for real engineers until Matt switches it on.
(This moves to GitHub issues once the agents are allowed to create them.)

## Ready

### 2. Ask for a Google review after a job
**Flag:** `reviewRequest`
**What Gary gets:** when he marks a job Done (and didn't mark it "Not for me"), the customer gets one friendly text asking for a review, with Gary's Google review link.

**Done when:**
- New setting: Google review link (blank by default; no text is sent while it's blank).
- One text per customer, ever; never to customers who texted STOP; never for declined jobs.
- Text: `Thanks for choosing {business}. If you've a minute, a quick Google review really helps a local engineer: {link}`.
- Shown in the simulator; a UAT journey covers it.

### 3. Website quick fixes
**Flag:** none (visual fixes to the existing site)
**Done when:**
- Proper favicon (flame, orange on navy, from DESIGN.md) replaces the framework default.
- Social preview card (Open Graph title, description and image) so shared links show a picture.
- "Check it on the Gas Safe Register" links to the Gas Safe Register check page.
- Desktop "Meet Gary" section: Areas sits beside the Meet Gary text, with no big empty gap.
- Area tags look like plain tags, not buttons; the base area says "Based here" in text, not just colour.
- Screenshots at 375px and 1440px in the PR.

### 4. "How did you hear about Gary?"
**Flag:** `heardAbout`
**Done when:** the website form has an optional "How did you hear about us?" (Google, recommendation, van, Facebook/Nextdoor, other); the answer shows on the enquiry; the admin metrics page counts them.

### 5. WhatsApp tab in the simulator (fake provider only)
**Flag:** `whatsapp`
**Done when:** the simulator can send a WhatsApp message (text and photo) as a customer; it becomes an enquiry like a text message, with photos attached; replies show as WhatsApp in the outbox. No real WhatsApp/Meta connection.

## In review

### Big job alert – text Gary straight away about boiler replacements
**Flag:** `bigJobAlert`
**What Gary gets:** when an enquiry looks like a big job, Gary gets a text straight away, even during working hours, and it sits at the top of his inbox just below gas smells. Everything else waits for his normal call-back time. Big job = new boiler, replacement, back-boiler or regular-to-combi conversion, a boiler quote, or a landlord with several properties.

**Done when:**
- The reader flags big jobs (new `big_job` flag) from voicemails, texts and website forms; reader scores stay at or above the CI thresholds.
- Gary gets one text per enquiry: `BIG JOB: new combi quote, SE3 Blackheath. {link}` (sent once, like the gas-smell text).
- Inbox order: gas smell, then big jobs, then the rest, with a "Big job" badge on the row.
- If the transcript mentions a back boiler, old hot water tank or cylinder, the job card shows "Conversion – copper cylinder likely".
- Settings: one switch "Text me straight away about big jobs" (on by default).
- Works in the simulator demo; a new UAT journey covers it.

**Out of scope:** price thresholds, scrap logging. Keep the "big job" list easy to change; Gary hasn't confirmed it yet.

PR open for Matt – feature flag `bigJobAlert`.

## Proposed – needs Matt's OK before building
From the MVP plan (Phase 1 diary, Phase 2 "get paid without the paperwork"). Each one is a small slice behind its own flag; the planner agent writes a short spec for each before Matt moves it to Ready.

6. **Book it** (`bookIt`) – from an enquiry, pick a day and a morning/afternoon slot; the customer gets a confirmation text; the job shows on a simple "This week" list.
7. **On my way** (`onMyWay`) – one tap on a booked job texts the customer "Gary's on his way, about N minutes".
8. **Today's jobs in order** (`dayPlan`) – booked jobs for today, ordered by area to cut London driving; a map comes later.
9. **Quote** (`quotes`) – add lines (labour, parts) to a job, text the customer a link to view and accept the quote.
10. **Invoice** (`invoices`) – turn a job or accepted quote into an invoice (VAT on/off per engineer), with a customer link page and PDF.
11. **Pay link** (`payLink`) – a pay-by-card button on the invoice page via a fake payments provider shaped like Stripe (no real payments).
12. **Chasers** (`invoiceChasers`) – friendly reminder texts at 7 and 14 days for unpaid invoices, stopped by payment or STOP.
13. **Service and certificate reminders** (`serviceReminders`) – when a service or landlord certificate job is done, text the customer 11 months later with a booking link.
14. **Scrap log** (`scrapLog`) – record scrap weight and amount paid against a job, for Gary's records and tax.

## Needs a decision from Matt
- **Webhook signature check** (must-do before any real phone number). Waits until the phone provider is chosen (Twilio and/or WhatsApp).
- **Trade packs:** move gas-specific job types, flags and badges into per-trade settings. Waits until the name and second trade are decided.

## Done
- Phase 1 enquiry capture, working hours, voicemail reader, simplification quick wins, demo week of 30 example enquiries, one-engineer demo, CI checks.
