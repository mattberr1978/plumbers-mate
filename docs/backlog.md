# Backlog

**How it works**
- Every job has an ID (e.g. `B1`). Builders put it at the start of their branch name: `agent/B1-review-request`.
- A builder takes the first job under **Ready** that (a) has no open or merged pull request whose branch starts with `agent/<ID>-`, and (b) whose **Needs** are already merged. Several builders can run at once on different jobs.
- Builders don't edit this file. Matt (or the planner, weekly) moves merged jobs to **Done**.
- Every feature is built behind its feature flag: on in the demo, off for real engineers until Matt switches it on at `/admin/features`.
- **Assumed** = a sensible default because Gary hasn't answered yet. Build it that way, keep it easy to change, and mention it in the PR.
- **Touches** = the main areas a job changes, so parallel builders can pick jobs that don't overlap.
- Database changes: use the next migration number with a descriptive name (`0007_bookings.sql`). Two PRs using the same number is fine as long as the names differ (they're applied by name, in order). Never edit a migration that's already merged.

Theme: **never miss a big job – win the work – and do the paperwork in the same app.** Gary only uses GasApp UK for **gas certificates and invoices**, so those are now top priority: once Plumbers Mate does both, he can drop GasApp. Gary hates complexity: fewest taps, big buttons, plain words.

---

## MVP – Gary live on real phones (top priority, 1 Dec 2026)
Decision (1 Dec): the bigger opportunity is **calls engineers don't answer** – most callers hang up without a voicemail and ring the next engineer. The MVP is "good enough" when **Gary's real missed calls get an instant text back and land in his inbox, and he can do a landlord record and an invoice as well as in GasApp**. Pipeline is why they sign up; paperwork is why they stay.

**MVP order** (builders: take these first, in this order, when their Needs are met):
1. **T0 · Live environment** and **T1 · Real phones** (below) – the new work.
2. Tonight's G2, G3, G4, C8, then **A2** (address finder), **D1 → R5 + I3** (paperwork to GasApp standard).
3. **H2** (Gary's own voice on the greeting) and **T3** (weekly "calls you'd have missed" text).
4. Minimum go-live hardening, moved up from Later: **S3** backups, **S4** limits and spend caps, **S6** error tracking and uptime, **S7** real timers, **S9** privacy basics.
**Parked until the pilot has run 2 weeks:** M1, I4, X1, F1 (WhatsApp), K1–K7 (admin), C3–C7, more certificate types.
**Pilot success (2 weeks):** missed calls caught, % that became enquiries, big jobs among them, average time to call back, and Gary still using it at the end.

### T0 · A live copy of the app for real engineers
**Flag:** none (setup)
**Done when:**
- `render.yaml` (or `docs/runbook.md` steps Matt follows) describes a **second** Render service, `plumbers-mate-live`, with its own disk, `NODE_ENV=production`, **not** in demo mode (no demo inbox buttons, no simulator, no demo data); log-in by a code texted to the engineer's mobile (already built for non-demo).
- `npm run add-engineer` script (reads values from prompts/flags, never from the repo) creates an engineer: business name, owner first name, mobile, business number, base postcode, Gas Safe number, hours. Nothing personal is committed.
- Feature flags on the live copy: on for Gary only via `/admin/features` (bookIt, bigJobAlert, paperwork, certificates, invoices, boilerPhotos); reviewRequest **off**.
- The demo site carries on exactly as now.
**Touches:** `render.yaml`, `scripts/add-engineer.ts`, `docs/runbook.md`, config.

### T1 · Real phones (Twilio) for one engineer
**Flag:** none – used when `PROVIDERS=twilio` (live copy only)
**Needs:** T0
**Done when:**
- Real providers behind the existing interfaces: **texts** sent from the engineer's business number; **calls** use the existing voice webhooks; **call-back bridge** (rings Gary, then connects the customer showing the business number); **recordings** fetched with the account credentials and stored by the files provider; **transcription** (Assumed: Twilio's own recording transcription for the pilot, behind the `Transcriber` interface so it can be swapped later); postcodes via postcodes.io; **travel** (Assumed for the pilot: estimate from postcode distance – no Google key needed – behind the `TravelTime` interface).
- **Divert mode** – an engineer setting "Missed calls divert from my mobile": a diverted call goes straight to the greeting/menu (never rings his mobile again – no loop); answerphone hours still decide what the text says.
- **Missed-call text-back on every hang-up**, including no voicemail and withheld-but-mobile numbers where possible; landline callers get the voicemail/greeting only (no text). One text per caller per day.
- Config only from Render environment: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_NUMBER` (names in `src/config.ts`, values never in the repo). H1 signature check stays on.
- **Spend guard:** max texts per engineer per day (Assumed 60) and per caller per day (3); alert Matt when hit.
- Tests use a fake HTTP layer – **CI never calls Twilio**. A `docs/runbook.md` "first live test" checklist: ring the number, hang up, leave a message, text it, call back from the inbox.
**Touches:** `src/providers/twilio/`, `src/providers/index.ts`, `src/server/voice.ts`, settings (divert mode), `src/config.ts`, docs.

### T3 · "Calls you'd have missed" – weekly text to the engineer
**Flag:** `weeklyReport`
**Done when:** every Monday 8am (cron via S7) the engineer gets one text, e.g. *"Last week: 6 calls you couldn't answer – 5 got your text back, 4 became enquiries, 1 new boiler. You called back in 22 min on average. {link}"*; the same numbers on a small **This week** card at the top of the inbox; Matt sees all engineers' numbers on `/admin/metrics`. Counts only real calls (not the simulator). Tests for the counting.
**Touches:** `src/server/metrics.ts`, `/api/cron/[job]`, inbox page, templates.

---

## Ready

> **Top priority (30 Nov 2026): certificates and invoices** – the D, R and I jobs below go first, in order (D1, R5, I3 are the "look professional" jobs and M1, A2 the menu and address jobs added 1 Dec; P1, P2, R1, I1, R2, R3 are built). Each waits for its **Needs**. Use the GasApp screens and the example gas safety record Matt has as *layout references only* – never copy real names, addresses, numbers or bank details into the repo; demo data stays fictional.

> **Next run (5 Dec 2026):** night 1 = N1, U1, W1, B4 · night 2 = C9, J1, W2, Y1. Matt's goal: slicker website, search for customers and dates, next boiler service booked automatically, small touches that make engineers smile.

### J2 · Add a job yourself (work that didn't come through the app)
**Flag:** none
**Needs:** night 2 merged (C9 customer search, J1 dates)
**Why:** plenty of work arrives outside Plumbers Mate – a call Gary answered, a WhatsApp, a neighbour at the door, a regular. Today he can only book something that came in as an enquiry, so those jobs never reach his diary, reminders, records or invoices.
**Done when:**
- A **+ New job** button on the Jobs tab (top right) and in the Inbox. One short page, top to bottom, all on one screen:
  1. **Who?** search customers as you type (C9); not found → name + mobile there and then (saved as a customer).
  2. **Where?** their properties as tap-to-pick, or a new address with the postcode finder (A2); "same as their address" ticked by default.
  3. **What?** chips: Breakdown · Boiler service · Landlord gas check · New boiler quote · Install · Other – with G3 job lengths.
  4. **When?** date shortcuts (Today, Tomorrow, pick a date) + time / slot, warning (not blocking) if it clashes or is outside his hours; or **"Not booked yet"** which puts it in the inbox to sort later.
  5. **How did they get in touch?** Phone · WhatsApp · In person · Recommended · Other (feeds "how did you hear" and the Monday numbers, but never counted as a missed call caught).
  6. Notes (optional).
- **Save** creates the enquiry (source `manual`) and, if a time was picked, the booking – so everything else just works: Jobs tab, records and invoices pre-filled, B4 next service, reminders. Optional tick "Text them a confirmation" (off by default; uses the normal booking text; never to opted-out numbers).
- Under 30 seconds for a regular customer: name → pick property → Service → Tomorrow 9am → Save. A demo journey checks this and the "Not booked yet" path.
**Touches:** Jobs page, Inbox page, `src/server/enquiries.ts` (manual source), `src/server/bookings.ts`, migration if the source list needs `manual`, journeys.

### G5 · Fault codes in the inbox
**Flag:** `faultCodes` (demo on, live off)
**Needs:** night 2 merged
**Why:** customers often ring with an error code. Gary already uses a manuals app (likely YourGasFault – he'll confirm) for diagrams, fault-finding and wiring, so we **don't** rebuild manuals or diagrams (copyright, and he has them). The gap is getting the code from the customer and having it on the card before he calls back.
**Done when:**
- **Ask for it up front:** the first text back to a no-heat / breakdown enquiry adds: "If your boiler is showing a code (e.g. F28 or EA), reply with it and the make – it helps Gary bring the right parts." (editable template; one line, alongside the photo ask). The answerphone greeting for option 1 says the same. Replies with a code attach to the enquiry.
- **Copy for his app:** a "Copy make, model and code" button on the card (e.g. "Worcester Bosch Greenstar 30i – EA") to paste into his manuals app. Add a question for Gary: "Which app do you use for boiler manuals and fault codes?" – if it supports links, a later job adds "Open in …".
- **Fault code data** in `src/domain/fault-codes.ts`: for **Worcester Bosch, Vaillant, Baxi, Ideal, Glow-worm and Viessmann** (Assumed – the brands most common in UK homes; add a question for Gary: "Which boiler makes do you see most? Do you already use a manufacturer's fault-code app?"), only the 8–10 commonest codes each (a short pointer, not a manual): code, short meaning, 1–3 likely causes, and the manufacturer's own manual or support page as the source link. **Written in our own words from the manufacturers' published manuals – never copied from another site's fault-code list** (UK database right). Mark ranges where a code means different things on different model families, and leave those out rather than guess.
- **The reader picks it up:** a code next to a known make in a voicemail transcript, text, or web form message ("F28", "f 28", "EA", "E119", "L.F.", "fault 22") is recognised; the make comes from the message or the data-badge photo label. A code with no known make is shown as "Code F28 – make not known" with no meaning.
- **Inbox card and enquiry page** show a fault line: "Worcester Bosch · **EA** – no flame detected. Likely: gas supply, ignition electrode, condensate blockage." Tap for the full entry with the source link. The wording always says **likely** and ends "Check the manufacturer's instructions"; never "diagnosis".
- A breakdown with a recognised lockout / no-flame / low-pressure code counts as **no heat** for inbox order (G2) when the message doesn't say otherwise.
- Tests: recognition for each brand's code formats; unknown make; a code inside a phone number or postcode is not matched (e.g. "SE12 8AA", "07700 900128"); at least 20 real-sounding demo messages in `data/` (fictional customers).
**Touches:** `src/domain/fault-codes.ts` (new), `src/server/reading.ts`, inbox card and enquiry page, `data/demo-enquiries.json` (a few examples), `data/gary-questions.json`, tests.

### W3 · "Engineer's notebook" – a website that looks like nobody else's
**Flag:** none (engineer website look)
**Needs:** night 2 merged (W2's live status line, FAQ, area pages)
**Why:** Matt: the site is "very generic". Chosen direction (5 Dec): **Engineer's notebook** – built from the trade itself. The look is fixed by the mock: `docs/design/website-notebook/mock.html` (open it in a browser) and `desktop.png` / `phone.png`. Match it closely; don't invent a different style.
**Done when:**
- **Palette and type (from the mock):** van navy `#1f2d36`, gas-pipe yellow `#e0a526` (text on it is navy), squared-paper cream `#f6f1e7` with a faint 24px grid, ink `#1b2328`, green `#1f7a4d` for "safe", red only for gas emergencies. Headings in **Barlow Condensed** 800 uppercase (very large in the hero), body in **Atkinson Hyperlegible** – both already installed. Hard ink borders with offset shadows (`4px 4px 0`) instead of soft cards.
- **Live strip** at the very top in pipe yellow, from W2's live status ("● On a job · back on the phone at 3pm", "Free to talk now", "Away until Mon 12 Jan"), with a "Leave a note" link to the form. The **"Smell gas? Call 0800 111 999"** emergency line must stay visible above or inside it – never removed.
- **Header:** logo mark, name in condensed caps, "Gas Safe reg. …" underneath, yellow **Call Gary** button.
- **Hero:** huge "Boilers sorted in Lee." (the area from the engineer's base, yellow), short lede, yellow **Get a boiler quote** + outline **Call** buttons, and the tilted **safety-tag card** (20 mbar ✓ Safe to use, gas tightness / flue / CO alarm, "Checked by Gary · Gas Safe …"), clearly labelled as an example ("What you get after every check") – not presented as a real customer's record. A yellow pipe line runs along the bottom of the hero.
- **Services as a pipe run:** a vertical yellow pipe with valve dots joining each service; New boilers is the dark, highlighted stop; each has a short chip ("Quote from photos", "Booked a year ahead", "CP12 same day").
- **Enquiry form as a "Job sheet"** card (dark title bar "Job sheet No. 0001", ink-bordered fields on cream, yellow **Send to Gary →** button). Keeps all W1 behaviour (errors focus, quote pre-pick, photos for boilers).
- **Areas as a route line** (Lee highlighted as the base, stops joined by pipe), linking to W2's area pages. FAQ, reviews and "Meet Gary" restyled to match (notebook cards, condensed headings).
- **Footer like the side of a van:** huge "GARY **GAS**", trade line, number.
- Works for any engineer (name, area, colours from their data), not hard-coded to Gary. Contrast AA everywhere (navy on yellow, never white on yellow); focus rings visible; reduced-motion stops the pulsing dot; mobile first (375px) with the sticky Call / Message bar restyled to match; Lighthouse mobile ≥ 95 / accessibility 100.
- Screenshots at 375 / 768 / 1440 in the PR, next to the mock.
**Touches:** `src/app/site/[slug]/`, `src/components/site/`, `src/app/globals.css` (site tokens only – the engineer app keeps its look).

### E1 · Share invoices and records from the phone
**Flag:** `shareDocs` (demo on, live off)
**Needs:** night 2 merged (same document page)
**Why:** Gary wants invoices and gas records to go from his own email or WhatsApp Business, with the PDF attached. No email service, domain or DNS needed.
**Done when:**
- A **Share** button on every finished invoice, gas safety record, service record and warning notice opens the phone's share sheet (Web Share API with files) with the **PDF attached** (`INV-0042 Gary Gas.pdf`) and a ready-made title and message, e.g. "Invoice INV-0042 from Gary Gas – £85.00, please pay by 18 Dec 2026", then the bank details and "Thanks, Gary". Records: "Your gas safety record for 4 Elm Road – next check due by 4 Dec 2027."
- Where files can't be shared (some desktop browsers), the button opens the email app (`mailto:`) with the subject and message filled in plus the private link, and downloads the PDF so it can be dragged in. The customer's email is filled in when we have it.
- After sharing, the document shows "Shared 6 Dec" and moves from draft to sent (same as Send by text, without a text). Cancelled documents can't be shared.
- The existing Send by text button stays; Share sits next to it with the same size and style.
- Tests for the message wording and the sent/shared status; a demo journey checks the button is there and the fallback link has the right subject.
**Touches:** document page and its client button component, `src/server/documents.ts` (mark shared), templates, `src/domain/features.ts`.

### N1 · Navigation that does what it says
**Flag:** none (wording and links)
**Done when:**
- The words you tap are the title you land on, one name per page everywhere: "Invoices and money" row → page **Invoices** (was "Money"); "Everything you've sent" → page of that name (was "Documents"); "Ideas and questions" → page of that name (was "Questions & ideas"); record pages say back to **Gas safety records** or the record's number (not "Records"/"Record").
- Back goes where you came from: New invoice / New gas safety record started from Paperwork go back to Paperwork; Invoice numbers and prices lives in Settings only and goes back to Settings (remove the copies on Paperwork and Invoices, or link them there with back to where you were); Change an invoice goes back to that invoice, labelled with its number.
- The bottom bar lights up the right section on every page (Paperwork deep inside records and invoices).
- A demo journey taps every row and back link from Paperwork and Settings and checks the title matches the tap and back returns to the start.
**Touches:** `src/app/(engineer)/inbox/**` page headers and links, `scripts/uat-journeys/navigation.cjs`.

### U1 · Three safety fixes from the 3 Dec audit
**Flag:** none (fixes)
**Done when:**
1. **Website form spam cap:** before creating an enquiry, count this engineer's `web_form` enquiries in the last hour; above 20, return ok but store and send nothing (log a warning). Also at most 3 web enquiries per phone number per day. Test: the 21st in an hour sends no text and stores nothing.
2. **Invoice "Pay by" date set when first sent:** sending a draft invoice resets `dueDate` to send date + payment terms and rebuilds its content. Test: drafted 1 Dec, 14-day terms, sent 20 Dec → due 3 Jan.
3. **"Stop." counts as an opt-out:** match the first word with punctuation removed ("Stop.", "stop please", "STOP!"). Test for each.
**Touches:** `src/server/webform.ts`, `src/server/documents.ts` / `invoices.ts`, `src/server/sms.ts`, tests.

### B4 · Next boiler service pencilled in automatically
**Flag:** `autoRebook` (demo on, live off)
**Needs:** nothing new (uses bookings, records and certificate reminders)
**What Gary gets:** when he finishes a boiler service record or a landlord / homeowner gas safety record, next year's visit is already in his diary as a **pencilled-in** booking, and the customer is asked to confirm a few weeks before. No admin.
**Done when:**
- Completing (signing) a service or gas safety record creates one provisional booking for the same property: **51 weeks after the visit** (same weekday, a week before the anniversary), at the same time of day.
- **Never a weekend or UK bank holiday:** a Saturday, Sunday or bank holiday moves to the working day before (bank holidays for England & Wales 2026–2028 as a small list in `src/domain/`). If Gary already has a booking then, use the nearest free slot earlier that week. Landlord records keep their legal anniversary: the booking is always on or before the due date, never after.
- Shows on the Jobs tab as **Pencilled in** (dashed, softer colour) with the customer, address and "Next service – confirm by text in Oct". Gary can move it (date picker) or remove it in one tap.
- The existing certificate-due reminder text (R4) now says when Gary has pencilled them in: "…Gary has pencilled you in for Tue 9 Nov at 3pm. Reply YES to confirm, or CHANGE and he'll call you." YES confirms the booking; CHANGE puts it in the inbox for a call back. Opted-out numbers get nothing.
- The record page and PDF-free summary say "Next service pencilled in: Tue 9 Nov 2027, 3pm".
- Tests: weekend/bank-holiday shift, clash shift, landlord never after due date, YES confirms, CHANGE lands in inbox, flag off = nothing created.
**Touches:** `src/domain/` (date rule + bank holidays), `src/server/certificates.ts`, `src/server/bookings.ts`, `src/server/reminders.ts`, Jobs page, record page, templates, migration if a booking status is needed.

### C9 · Find a customer fast
**Flag:** none
**Done when:**
- A search box at the top of **Customers and landlords** filters as you type (no Search button) on name, phone (any format: 07700 900123 / +447700… / 900123), postcode (with or without space), street and town, including the addresses of their properties. Matching text is highlighted.
- Under 3 letters it shows the 10 most recent customers; no matches shows "No one called *xyz* – Add them as a new customer" with the name pre-filled.
- The same search is offered when picking a customer for a new record or invoice.
- Works for 2,000 customers without lag (server-side query, debounced).
- Tests for each field and the phone/postcode forms.
**Touches:** `src/server/customers.ts`, customers page, new record / new invoice pick pages.

### J1 · Find jobs and paperwork by date
**Flag:** none
**Done when:**
- **Jobs tab:** quick chips **Today · Tomorrow · This week · Next week · This month**, plus a date-range picker; "Jump to date" opens the day. Past jobs are reachable ("Last week", "Pick dates").
- **Everything you've sent, Gas safety records, Invoices:** the same chips plus a search box (customer, address, record/invoice number). Invoices also filter by status (Not paid / Overdue / Paid).
- Chips remember the last choice for the session; empty results say what was searched and offer "Clear".
- Tests for the date ranges (London time, week starts Monday).
**Touches:** Jobs page, documents / certificates / invoices list pages and their server queries.

### W2 · A website that wins the job (after W1)
**Flag:** none (engineer website)
**Needs:** W1
**Done when (best practice from UK trade-site guides, Dec 2026):**
- **Live status line** under the hero: "Gary's on a job – he'll call you back after 3pm" / "Gary's free to talk now" / "Away until Mon 12 Jan", from his real hours (no new settings).
- **FAQ block** answering what customers ask (and Google's AI answers pick up): How long does a boiler service take? (about an hour) · How often do I need a landlord gas safety certificate? (every 12 months) · Do you do free boiler quotes? (from Gary's settings – ask him; until then leave the price questions out) · What areas do you cover? With FAQ schema.
- **LocalBusiness / Plumber schema** (JSON-LD) with name, phone, areas, Gas Safe number, opening hours.
- **One page per area** (`/site/gary-gas/lewisham` …) with a short local intro and the same enquiry form – for "gas engineer Lewisham" searches. Linked from Areas covered.
- **Speed:** mobile Lighthouse ≥ 95 performance and 100 accessibility on the demo site; images lazy and sized.
- **Recent work** section that shows only real job photos Gary chooses from his inbox (hidden until he picks some; demo shows a tidy "Your job photos appear here").
**Touches:** `src/app/site/[slug]/`, `src/components/site/`, `src/server/site-data.ts`.

### Y1 · Little things that make it a pleasure (engineer app)
**Flag:** none
**Needs:** N1
**Done when:**
- **Undo, not "Are you sure?"** for Mark paid, Done, Remove appliance, Cancel booking: it happens at once with an Undo bar for 6 seconds.
- **A small win on Mark paid:** "Nice one – £85 in. £340 still owed." (real numbers).
- **Every empty list has one helpful action:** no customers → Add your first customer; no records → Start a gas safety record; no jobs today → "Nothing booked today – 3 enquiries waiting" linking to the inbox.
- **Friendly times everywhere:** "today 3pm", "tomorrow", "Tue 9 Dec" (never ISO dates); money always £0.00.
- **Buttons say what happens:** "Send to Sarah by text", not "Submit".
- **Saved ticks:** forms show "Saved ✓" next to the button for 2 seconds instead of a banner.
**Touches:** shared components (`src/components/inbox/`), invoices and jobs actions, list pages.

### W1 · Website fixes from the 4 Dec review
**Flag:** none (fixes to the existing engineer website)
**Why:** a review of Gary's demo site at 375 / 768 / 1440px found six things that lose or confuse customers. Each is small; do them as one PR.
**Done when:**
1. **Form errors are seen (must fix).** After a failed send, the first box with an error gets focus and scrolls into view (today the page stays at the button, the name error is off-screen on a phone, and screen readers aren't told).
2. **Quote buttons pre-pick "New boiler".** "Get a boiler quote" (hero) and the button in the New boilers card open the form with *What do you need?* already set to New boiler / boiler quote, so the boiler questions and photo boxes show straight away (e.g. `#enquiry` link with `?job=install`, or a small client handler).
3. **One name per action.** Both quote buttons say **Get a boiler quote**; the top menu link and the phone bottom bar say **Message Gary**; the form button stays **Send to Gary**.
4. **No unfinished placeholders in the demo.** Replace the dashed "Photo of Gary and the van goes here (only shown in the demo)" box and the "[Add a real review…] — Placeholder" cards with one tidy line, e.g. *"Your photo and Google reviews appear here."* Never invent reviews. Live sites are unchanged (they already hide both).
5. **After sending, the phone bottom bar shows only Call** (not "Message Gary", which just scrolls back to the thank-you box).
6. **Visible keyboard focus:** a 2px ring in the site's orange on links, buttons and form boxes (today it's the browser's thin default, faint on the dark navy hero).
- A demo journey checks 1–3: empty send focuses *Your name*; tapping Get a boiler quote shows the boiler questions; button names match.
**Touches:** `src/app/site/[slug]/page.tsx`, `src/components/site/enquiry-form.tsx`, `src/components/site/buttons.tsx`, `src/app/globals.css`, `scripts/uat-journeys/`.

### D1 · Proper PDF engine (shared by certificates and invoices)
**Flag:** none (internal – same PDFs, better output)
**Needs:** R2, R3 merged
**Why:** the home-made PDF writer can't draw tables or coloured cells, mis-prints characters outside Windows-1252 (CO₂ comes out as "CO?"), and long labels overlap their values. Certificates and invoices need to look as good as GasApp's.
**Done when:**
- PDFs are drawn with a maintained pure-JavaScript library that runs in Render's 512 MB (e.g. `pdfkit` or `pdf-lib`; **not** headless Chrome) with an embedded open-licence font (e.g. Inter or Source Sans 3) so £, –, ₂ and ’ all print.
- A small table helper: column widths, header row with fill colour, cell borders, text wrapping inside cells, row height grows with the text, repeats the header on a new page.
- A4 portrait and A4 **landscape** pages; optional logo (Gary uploads it in Business details – PNG/JPG, max 1 MB) printed top right.
- Existing document types still render; tests check the PDF opens, has the right page count/orientation, and that "CO₂" and "£" are in the text layer.
**Touches:** `src/lib/pdf/`, Business details (logo upload), `package.json`.

### R5 · Gas safety record that looks like the real thing
**Flag:** `certificates`
**Needs:** D1
**What Gary gets:** a landlord/homeowner gas safety record on **one landscape A4 page** in the familiar grid layout landlords and agents expect – same blocks, same order as the GasApp record he issues now (layout only; Plumbers Mate's own colours, no GasApp branding).
**Done when (PDF layout, top to bottom):**
- **Title row:** "Domestic Landlord / Homeowner Gas Safety Record" (or Homeowner / Boiler service record), then a small 2×2 grid: Date · Ref (his own job ref, optional) / Gas Safe Reg No · Record no. Gary's logo top right.
- **Three boxes side by side:** *Details of registered business* (name, address, postcode, contact number) · *Landlord / homeowner / agent* (name, address, postcode, contact number) · *Details of site* (occupier/tenant name, address, postcode, contact number) – coloured header band, label cells tinted, value cells white.
- **Appliance details table** (one row per appliance, numbered): Location · Type · Manufacturer · Model · Owned by landlord · Inspected? · Flue type. Directly under it **Inspection details** (same row numbers): Operating pressure (mbar) or heat input (kW) · Safety devices operating correctly? · Satisfactory ventilation? · Visual condition of flue & termination · Flue operation checks · Combustion analyser reading (ratio) · Serviced? · **Safe to use?** · Visual inspection only?
- **Right-hand column:** *Final check results* – gas tightness test, main protective equipotential bonding, emergency control accessible, pipework visual inspection, CO alarm fitted and working, smoke/fire alarm fitted and working; then **Notes** (free text).
- **Defects table** (per appliance row): Defects identified · Remedial work details · Label & warning notice (Yes/No, with the warning notice number if R3 issued one) · **Combustion performance readings – Low: CO, CO₂, Ratio | High: CO, CO₂, Ratio**.
- **Bottom row:** large "Next inspection is due before: {date}" panel · *Record issued by* (signature, engineer name, Gas Safe licence no, date) · *Received by* (signature, name, position – Tenant / Landlord / Agent / Homeowner, date).
- **Footer:** short plain statement that the record documents the checks required by the Gas Safety (Installation and Use) Regulations 1998 (as amended), that some outcomes are from visual inspection only, that flue lining/integrity isn't inspected unless recorded, and that the business/engineer can be checked at gassaferegister.co.uk or 0800 408 5500. Builder writes this wording fresh – don't copy GasApp's text.
- Unsafe answers (Safe to use = No, tightness Fail) print in red; "Yes/Pass" in normal ink. Up to **6 appliances** fit on the page; more spill to a second landscape page with the tables continued.
**Form changes needed to fill it (add to the R1/R2 form, nothing pre-ticked):** site occupier name + contact number (separate from landlord); landlord/agent contact number; optional job Ref; per appliance "Visual inspection only?" and **low and high** combustion readings (CO ppm, CO₂ %, ratio – optional, both); smoke/fire alarm fitted and working (Yes/No/N/A); a Notes box; **Received by** name, position and optional signature. Old drafts open fine with the new fields blank.
**Tests:** PDF is one landscape page for 1–6 appliances; two pages for 7; every required field appears in the text layer; unsafe row renders; a demo record matches a stored layout snapshot (text positions), and a screenshot is saved in `docs/screenshots/R5/`.
**Touches:** `src/domain/gsr.ts`, certificate form pages, `src/lib/pdf/` (new GSR template), tests.

### I3 · Invoice that looks like a proper invoice
**Flag:** `invoices`
**Needs:** D1
**What Gary gets:** a clean one-page A4 invoice in the layout he sends now – and the **job address can differ from who pays** (e.g. a contractor pays for work at a tenant's flat).
**Done when (PDF layout):**
- **Header:** logo + business name, address, phone (left); big **INVOICE** (right).
- **Three columns:** *Bill to* (customer name + address) · *Job address* (if different; hidden if the same) · *Invoice no.* and *Issue date* (and *Due date*).
- **Lines table** with a dark header row: Description (wraps to several lines – e.g. his contractor job ref + "installation of new boiler and associated works, completed 26/11/26") · Qty · Unit price · Amount; then right-aligned **Subtotal**, VAT (only if VAT registered), **Total**.
- **Payment terms & details** panel (light grey, rounded): "This invoice is due to be paid within {n} days." then Bank name · Account name · Account number · Sort code · VAT number (if any).
- PAID invoices get a clear "PAID {date}" stamp; cancelled ones "CANCELLED".
**Form changes:** "Job address is the same as the customer's address" switch (on by default) with a job address when off; account name in Business details; an invoice **number prefix** Gary can set (e.g. per contractor – Assumed: one prefix, set in invoice settings) as well as the start number.
**Tests:** one page for up to ~15 lines; long descriptions wrap; job address shows only when different; VAT row only when registered; bank details only on invoices.
**Touches:** `src/domain/invoices.ts`, invoice pages, Business details, `src/lib/pdf/` (invoice template), tests.

### M1 · One "More" tab for Hours and paperwork
**Flag:** none (navigation tidy-up; paperwork links still only show when their flags are on)
**Needs:** R2, R3, R4, I2 merged (they all touch the settings page)
**What Gary gets:** the bottom bar stays simple – **Inbox · Jobs · Ideas · More** – and everything that isn't today's work lives under **More**, grouped into short sub-pages.
**Done when:**
- Bottom tab **Hours** becomes **More** (icon: menu/grid). `/inbox/more` shows two big groups:
  - **Calls** – Answerphone switch (as now) · Hours · Going away.
  - **Paperwork** (if `paperwork` on) – Certificates (new record, list) · Invoices (new, Money / unpaid) · Customers & properties · Documents (everything sent) · Business details.
  Then **Account** – Log out (moves here from the inbox header).
- Each item opens its own page with a back link to **More** (not to Hours), and pages that are a step in a journey keep their own back step (e.g. appliance 2 → back to the record, not to More). Breadcrumb-style header titles: "More › Paperwork › Invoices".
- Starting points stay one tap from where Gary is: an enquiry/customer still has "New gas safety record" and "New invoice" buttons; a certificate has **Turn into invoice** (adds the missing link from R1 → I1: customer, property and a "Landlord gas safety record" line pre-filled).
- Old URLs keep working (redirect `/inbox/settings` → `/inbox/more/hours`, etc.) so UAT journeys and bookmarks don't break; update journeys that click "Hours".
**Tests:** tab bar shows Inbox/Jobs/Ideas/More; More hides Paperwork when the flag is off; every sub-page back link goes to the right parent; Turn into invoice pre-fills; redirects.
**Touches:** `src/components/inbox/tabs.tsx`, new `/inbox/more` pages, settings pages, certificate/document pages, UAT journeys.

### A2 · Address finder (postcode lookup) and "same address"
**Flag:** `addressFinder`
**Needs:** P2 (merged); best after M1
**What Gary gets:** type a postcode, tap **Find address**, pick the house from a list – no more typing addresses on a phone. Pairs with C8: picking an address for a new landlord/homeowner saves the customer and property together. And the property (or job address) can just be "the same as the customer's address".
**Done when:**
- A shared `AddressField` component: postcode box + **Find address** → list of addresses at that postcode → tap one to fill lines 1–3, town and postcode (still editable); "Enter it myself" for anything not listed. Used on: customer, property, gas safety record (landlord, site), invoice job address, Business details.
- New `addresses` provider: **fake** in the demo (a handful of fictional streets for SE3/SE6/SE9/SE12/SE13 postcodes); **real** one picked at go-live (Assumed: getAddress.io or Ideal Postcodes – UK Royal Mail PAF data, pay-per-lookup; Matt adds the key in Render, never in code). postcodes.io (free) is kept for area/travel, it doesn't return house addresses.
- Lookups cached per postcode for 30 days; limited per engineer per day (Assumed 200) so a bug can't run up a bill.
- **Same address:** on a property – "Same as the customer's address" switch (on by default for homeowners, off for landlords' rentals); on an invoice – "Job address is the same as the customer's" (as I3). Stored as a real copy, so changing the customer later doesn't silently change past certificates.
- Addresses stored in structured parts (line1, line2, town, postcode) everywhere they're entered, and printed in that order on PDFs.
**Tests:** finder fills the parts; manual entry works with no provider; same-address copies; cache hit doesn't call the provider; daily limit; fake provider only returns fictional data.
**Touches:** new `src/components/address-field.tsx`, `src/providers/` (addresses), customer/property/certificate/invoice/business forms, migration for structured address parts.

> **Gary's answers (1 Dec 2026)** – O2; fair price £25/month; service, landlord certificate and breakdown about 1 hour each, install 4–6 hours; uses the WhatsApp Business app; an accountant does his accounts; paid by bank transfer; **no set prices – depends on travel**; not VAT registered; **don't send Google review texts**; starts from home in Lee; diary is "in my head"; gives both a slot and an exact time; **big job first** (before an elderly customer with no heating); big job = **new boiler installation**. Idea: auto-reply asking for **a photo of the boiler, the data badge if visible, and the pipework below the boiler**. The G and C8 jobs below put these in; walkthrough findings from 1 Dec are in C8 and A2.

### G2 · Inbox order and "big job" as Gary wants it
**Flag:** `bigJobAlert` (existing)
**Done when:**
- Inbox order becomes: **gas smell → big job → vulnerable / no heat → the rest** (newest first within each). Gas smell always stays top.
- Vulnerable and no-heat enquiries keep their blue tag, their "Vulnerable" chip and the **instant urgent text** to Gary exactly as now – only their place in the list changes.
- "Big job" = **new boiler installation**: new/replacement boiler, boiler quote, back-boiler or regular-to-combi conversion. **Remove** "landlord with several properties" from the big-job patterns (it becomes an ordinary enquiry; C7 still handles multi-property visits). Reader eval and A1 tests updated to match; eval thresholds unchanged.
**Touches:** `src/domain/bigjob.ts`, `src/server/inbox.ts`, tests, `data/demo-enquiries.json` expectations.

### G3 · Job lengths and an all-day slot for installs
**Flag:** `bookIt` (existing)
**Done when:** default lengths: service / landlord certificate **60 min**, breakdown (no heat) **60 min**, plumbing 60, other 60, **install 5 hours (shown as "about 4–6 hours")**. Book it offers **All day (8–5)** as a slot, pre-selected for installs; the customer text says "all day". Jobs tab shows "All day". Tests for each default.
**Touches:** `src/domain/booking.ts`, book page, templates, tests.

### G4 · Ask for boiler photos in the first reply
**Flag:** `boilerPhotos`
**What Gary gets:** before he rings back he can see the boiler, its data badge and the pipework underneath – so he knows the make/model and what he's dealing with.
**Done when:**
- For boiler jobs (no heat, service/certificate, install, and "other" that mentions a boiler) the first text to the customer includes the photo link: "Could you send a photo of your boiler, the data badge (the sticker with the model) if you can see it, and the pipes underneath? {link}". One combined text, as now.
- The photo page asks for those **three photos** with a picture-hint for each (boiler front · data badge · pipework below), each optional, max 6 photos; the boiler-quote questions only show for installs.
- Photos show on the enquiry labelled (Boiler / Data badge / Pipework). Works for calls, texts and the website form.
- Later (not this job): read the make and model from the data-badge photo.
**Touches:** `src/server/enquiries.ts` (acknowledge), install/photo page, enquiry page, templates, tests, UAT journey.

### C8 · Customers that fit the trade (walkthrough fixes)
**Flag:** `paperwork` (existing)
**Needs:** R2, R3 merged
**Done when:**
- **Name and address in proper boxes (Matt, 1 Dec):** **First name** and **Surname** as separate boxes (surname optional; agents and contractors get **Company name** instead), always editable – an **Edit details** button on every customer and property. Address as **House number and street · Address line 2 (optional) · Town or city · Postcode**, stored in separate columns (migration moves old one-line addresses into line 1). Same boxes everywhere an address is entered: customer, property, landlord and site on records, invoice job address, Business details. A2's address finder fills these boxes.
- **"Save as customer" from an enquiry opens the Add customer form pre-filled** – first name and surname split from the name heard on the call/text (Gary can change or add the surname), phone, **postcode**, and any street/town the reader picked up – Gary checks and taps Save. It never saves straight away.
- **Property "Same as their address"** switch (on by default for homeowners): copies the boxes over.
- **"Who are they?"** when adding a customer: Homeowner · Landlord · Letting agent · Contractor (big buttons). Homeowner: their address **is** the property – "Same as their address" on by default, no separate property step. Landlord: prompt "Add their first property". Agent: also "Landlord's name" (printed on records). Contractor: bills go to them, jobs are at other addresses (e.g. T Brown → tenant's flat).
- **Customer page:** main buttons **New gas safety record** and **New invoice**; "+ Add property" is a link that opens the form; each property shows tenant name and next record due.
- **Start a record or invoice with "Who's it for?"** – search existing customers/properties or "New landlord / New customer", which saves them as a customer + property in the same step (no free-typed landlord that's never saved). Records list no longer opens a blank record.
- **Tenant on the record:** "Who's living there?" (name, mobile) on the landlord step, pre-filled from the property; when sending, "Text the tenant a copy too" (tenants must have a copy within 28 days).
- **Phone numbers** shown as 07700 900321 and tap-to-call everywhere; "Billing address" renamed "Address for the bill".
- **Enquiry page:** "Save as customer" is hidden behind the action dock – move it into the page above the dock (bug).
- **Appliance form:** tap-to-pick lists (makes: Worcester Bosch, Vaillant, Ideal, Baxi, Viessmann, Glow-worm, Potterton, Alpha; types: Combi / System / Regular boiler, Hob, Cooker, Fire, Water heater; flue: Room sealed fan flue, Open flue, Flueless, Balanced flue) with free text still allowed; **Copy appliance**; if **Inspected = No**, skip the remaining checks. Date of check has **Today** / **Yesterday** buttons.
- **Turn into invoice** on a sent record (customer, property and a certificate line pre-filled – no price, Gary types it).
**Touches:** customers pages/server, certificates pages, invoices new page, enquiry page, tests, UAT journeys.

### I4 · Prices that depend on travel
**Flag:** `invoices` (existing)
**Done when:** quick-add items have **no fixed price** – the price box is empty and focused, showing "last time: £X" for that item (and that customer) as a hint only; Gary can still set a usual price if he wants. Bank transfer only (no card links). Tests.
**Touches:** `src/domain/invoices.ts`, invoice pages.

### X1 · Accountant export
**Flag:** `invoices` (existing)
**Done when:** Money page → **Send to my accountant**: pick a month or a tax year (6 Apr–5 Apr) → CSV of invoices (number, date, customer, job address, total, paid date, status) + a one-page PDF summary (invoiced, paid, unpaid); download or email to the accountant's address saved in Business details. Monthly totals on the Money page (like GasApp).
**Touches:** invoices server/pages, Business details.

### P1 · Business details and documents
**Flag:** `paperwork`
**What Gary gets:** one place for the details that go on every certificate and invoice, and a tidy PDF of each document he can text or email.
**Done when:**
- Hours/settings gets a **Business details** page: trading name, limited company name and number, address, Gas Safe registration number, engineer name and Gas Safe licence (ID card) number, phone, email, logo (optional), bank name / sort code / account number for invoices, payment terms (Assumed: 14 days), "VAT registered" switch (Assumed: off – no VAT shown).
- A document store: each document has a type, number, customer/property, JSON content, a PDF, status, created/sent dates. PDFs are generated server-side (one shared, print-friendly A4 template with Gary's details in the header).
- **Send**: a private link (long random token, no login, can be revoked) texted to the customer, or emailed through an `email` provider (fake in the demo; outbox shows it). The PDF is also downloadable by Gary.
- Bank details are never logged or shown in the simulator outbox; demo uses an obviously fake account.
- Documents are kept at least 3 years and can't be hard-deleted by Gary (they can be voided).
**Touches:** new `src/server/documents.ts`, `src/lib/pdf/`, settings pages, providers (email), migration `docs`.

### P2 · Customers and properties
**Flag:** `paperwork`
**Needs:** P1
**What Gary gets:** he types a customer once. Landlords keep a list of their properties, so next year's certificate is pre-filled.
**Done when:** a customer (name, phone, email, billing address) can have one or more properties (address, postcode, tenant name/phone optional, "rented" yes/no); creating one from an enquiry copies name, phone, address and postcode; search by name/postcode; tests for RLS (one engineer can't see another's).
**Touches:** `src/server/customers.ts`, new pages under `/inbox/customers`, migration.

### R1 · Landlord gas safety record (CP12)
**Flag:** `certificates`
**Needs:** P1, P2
**What Gary gets:** fill in the landlord gas safety record on his phone at the job, sign on the screen, send it to the landlord before he leaves.
**Done when:**
- Form, built for a phone, one appliance at a time: **landlord/agent** name and address; **property** address; **each appliance** – location, type, make, model, landlord's appliance Y/N, inspected Y/N, flue type, operating pressure (mbar) or heat input (kW), combustion reading (CO ppm / CO₂ % / ratio) optional, safety device correct Y/N, ventilation satisfactory Y/N, flue visual & spillage/flue flow test pass/fail/N/A, appliance serviced Y/N, **safe to use Y/N**; **installation** – gas tightness test pass/fail, emergency control valve accessible Y/N, protective equipotential bonding Y/N, pipework visual OK Y/N, CO alarm fitted/tested Y/N; **defects and remedial action** (free text per appliance); warning notice issued Y/N.
- Must include what HSE lists for a gas safety check record: description and location of each appliance/flue checked, defects and remedial action, the date, the property address, landlord (or agent) name and address, the engineer's name, signature and Gas Safe registration number, and confirmation that the checks in reg 26(9) (a)–(d) were done (the form states it on the record).
- Nothing is pre-ticked "safe" – each appliance must be answered; can't finish with blanks in required fields. Copying last year's record (P2) copies appliances and locations only, never the results.
- Engineer signature drawn on screen; customer signature optional. Record number sequence (e.g. `GSR-0001`), **next check due** = date + 12 months shown on the record.
- PDF + send (P1). The record can't be edited after sending – "Correct it" makes a new version that references the old.
- Demo: a fictional landlord with two flats; UAT journey fills and sends one.
**Touches:** `src/server/certificates.ts`, `/inbox/certificates`, PDF template, migration.

### R3 · Gas warning notice
**Flag:** `certificates`
**Needs:** R1
**Done when:** from an unsafe appliance on R1 (or on its own), Gary issues a warning notice: classification **Immediately Dangerous** or **At Risk**, what's wrong, action taken (turned off / disconnected / labelled), whether the customer refused permission to make safe, customer signature optional; RIDDOR-reportable box for ID with gas escape/CO; PDF + send; it's linked from the record. Wording follows the current Gas Safe "Gas Industry Unsafe Situations Procedure" categories – the builder must keep the labels exactly ID / AR and not invent new categories.
**Touches:** `src/server/certificates.ts`, PDF template.

### I1 · Invoices
**Flag:** `invoices`
**Needs:** P1, P2
**What Gary gets:** an invoice in a few taps – from a job, a booking or a certificate ("Turn into invoice" like GasApp) – sent by text or email, and he can see what's unpaid.
**Done when:**
- Lines: description, quantity, unit price; quick-add buttons for his common items (Assumed: Landlord gas safety record, Boiler service, Call-out + first hour, Labour per hour, Parts) with prices he sets once.
- Invoice number sequence that can **start from a number Gary chooses** (to carry on from GasApp), date, due date (payment terms), his Ltd details and bank details, customer and property, total. VAT only if the VAT switch is on (Assumed: off).
- From a certificate: customer, property and a line for the certificate are filled in.
- Statuses: Draft → Sent → Paid (tap "Mark paid", with the date) or Void. Unpaid and overdue list on a new **Money** view (tab or section).
- PDF + send (P1); sent invoices can't be edited, only voided and re-issued.
**Assumed:** no card payments yet (bank transfer only); no CIS deduction line yet (see Needs a decision).
**Touches:** `src/server/invoices.ts`, `/inbox/invoices`, PDF template, migration.

### R2 · Homeowner gas safety record and boiler service record
**Flag:** `certificates`
**Needs:** R1
**Done when:** the R1 form is reused for a homeowner (no landlord section, "next check due" optional) and a **boiler service record** (one appliance, service checklist: cleaned, seals, burner, heat exchanger, condensate, readings, safe to use); same PDF/send/versioning; demo journey.
**Touches:** `src/server/certificates.ts`, PDF templates.

### R4 · Certificate due reminders
**Flag:** `certReminders`
**Needs:** R1, S7 (real timers) for go-live – builds and tests fine without it
**What Gary gets:** repeat work. Landlords get a text a month before their gas safety record is due, and Gary sees "due next month" in a list he can book from.
**Done when:** a daily job finds records due in 30 days (Assumed) and texts the landlord once ("Your gas safety check at 4 Elm Rd is due by 14 Jan – reply YES and Gary will book you in"); YES creates an enquiry linked to the property; opt-outs respected; a "Due soon" list on the Jobs tab.
**Touches:** `src/server/reminders.ts`, `/api/cron/[job]`, jobs page.

### I2 · Chase unpaid invoices
**Flag:** `invoices`
**Needs:** I1
**Done when:** Gary can send a polite reminder for an overdue invoice in one tap (template editable); optional automatic reminder at 7 days overdue (Assumed: off); never more than one automatic reminder per invoice.
**Touches:** `src/server/invoices.ts`, templates.

---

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

### G1 · "Copy to GasApp"
**Flag:** `copyToGasApp`
**What Gary gets:** on an enquiry or booked job, a **Copy to GasApp** button that puts the customer's details on his phone's clipboard, laid out in the order GasApp asks for them, so he never retypes a customer.
**Done when:**
- Copies: customer name, address lines, postcode, phone, job type, boiler make, and a one-line note (summary + booked date if any) – each on its own line, labelled, in GasApp's order (Name / Address / Postcode / Contact number / Notes). Empty fields are left out.
- Shows "Copied – paste into GasApp" for 3 seconds; works on iPhone Safari and Android Chrome (uses the Clipboard API with a fallback text box to long-press-copy).
- No customer data is sent anywhere else.
- Tests: the copied text for a full and a sparse enquiry; flag off = no button.
**Touches:** enquiry detail page, a small client component, `src/server/` formatter.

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

### C7 · Several properties, one visit (landlords)
**Flag:** `bookIt` · **Needs:** C1
**What Gary gets:** when booking a landlord, **Add another property** lets him book several addresses for the same landlord on the same visit (e.g. four flats on one street), with one confirmation text to the landlord listing them all.
**Done when:** a booking can hold 1–10 addresses (each with its own postcode); the job list shows "4 properties"; total length = per-property length × count (Assumed: 45 min each for certificates); cancel/change applies to the whole visit; tests for one and several properties.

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
- **Ballpark price by text** (was D1 "quote") – GasApp does formal quotes. Only worth building if Gary wants a fast "roughly £X, I'll confirm after a look" text for big jobs. Waiting on Gary ("Do you quote in GasApp?").
- **CIS on invoices** – does Gary invoice T Brown (or any contractor) with a CIS deduction line, or does the contractor self-bill? If he needs it: a "CIS 20% on labour" option on I1. Waiting on Gary.
- **Card payments on invoices** – pay links (Stripe/SumUp) once I1 is in use. Later.
- **Accountant export and monthly totals** – GasApp shows invoice totals per month (paid / unpaid), a CIS customer summary, invoices by customer and "Export to CSV". Small; after I1 – worth doing with the CIS answer.
- **Other certificate types** – Benchmark/commissioning, installation/completion certificates, non-domestic: only if Gary does them (ask which GasApp forms he actually uses).
- **Trade packs** – move gas-specific job types, flags and badges into per-trade settings. Waits until the name and second trade are decided.
- **Real phone provider go-live** – Twilio number + call divert vs WhatsApp. Gary is on **O2** and uses the **WhatsApp Business app** (so the WhatsApp route must not take his number off the app – check Meta's app + API 'coexistence' before choosing). Still to confirm: happy to divert? H1 can be built now.
- **Scrap log** (`scrapLog`) – record scrap weight and amount paid against a job; could later show on the invoice as a credit. Low priority.
- **Stock (Phase 3)** – van stock list, parts used on jobs, reorder suggestions. Later – check first what GasApp covers.

## In review
(Open pull requests are the source of truth: see GitHub → Pull requests.)

## Not building (and why)
- (Reversed 30 Nov 2026: invoices and gas certificates are now top priority – see P/R/I jobs in Ready.)

## Done
- Phase 1 enquiry capture, working hours, voicemail reader, simplification quick wins, demo week of 30 example enquiries, one-engineer demo, CI checks, feature flags, agents in GitHub.
- **Big job alert** (`bigJobAlert`) – PR #5.
- **A1** Safety-first inbox order – PR #10.
- **B1** Google review request (`reviewRequest`) – PR #9. **Gary doesn't want review texts (1 Dec)** – leave `reviewRequest` off for him; keep for other engineers.
- **C1** Book it (`bookIt`) – PR #8.
- Questions & ideas page for Gary (`feedback`) – PR #7.
