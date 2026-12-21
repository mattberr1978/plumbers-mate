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

> **Run 9 – overnight, 21 Dec 2026: calm and clear.** Make the app beautiful and easy for a plumber – the feel of Apple's own iPhone apps, not a copy of them. Eight jobs, each on its own screens so they don't clash: AP1 to AP8. Every builder reads **`docs/design/app-style.md`** first and builds with **`src/components/ui/grouped.tsx`** (`Group`, `Row`, `StaticRow`, `FoldRow`, `primaryBtn`, `secondaryBtn`, `plainBtn`). Started from `docs/overnight-jobs.txt`.

### The Run 9 bar (every AP job)
- **If in doubt, simpler.** Remove before you add. Each job should end with fewer boxes, buttons and words on its screens than it started with.
- **Use the shared pieces.** Lists are `Group` + `Row`; rare things are `FoldRow` or a nested page. Don't restyle `src/components/inbox/tabs.tsx`, `globals.css` or `src/components/ui/*` – that's AP1's. If a shared piece is missing something, add a prop in your PR notes instead and work around it locally.
- **Everything lines up:** 16px side margins, spacing from 4·8·12·16·24·32, 12px radius. Check the 375px screenshot for anything a few pixels off.
- **Nest journeys:** a screen does one job; the next step is a tap away with a back link named after where you came from.
- **One smart default and one small smile per job** (see the style doc) – name them in the PR.
- **Height budget** from the job, checked by a journey at 390×844 on the demo.
- **No behaviour changes** beyond layout, wording and defaults the job names. All existing journeys still pass; only change a selector when a thing moved, never to weaken a check. Keep every `data-testid` that a journey uses.
- Screenshots at 375px before and after in the PR.

### AP1 · The look: type, colour, header and tab bar
**Flag:** none · **Model:** opus
**Why:** the app mixes three fonts, heavy borders and condensed caps everywhere. It should feel calm and native on an iPhone.
**Done when:**
- `globals.css`: the app font becomes the phone's own (`-apple-system, system-ui, "Segoe UI", Roboto, sans-serif`); Barlow Condensed only on large page titles and big numbers. Body 17px. Background a soft warm grey; cards white; hairlines lighter (`steel` at about 70%).
- `AppHeader` (tabs.tsx): a large title (30–34px) on the background colour, not a dark slab; the back link above it in the accent colour ("‹ Diary"); optional right-hand action stays. The Inbox header keeps the business name and the answerphone switch, restyled to match.
- `AppTabs`: a light bar with a blurred translucent background, filled icon and accent colour for the current tab, grey for the rest, badge as a small red dot with the number. Still 5 tabs, same links and labels.
- `src/components/ui/grouped.tsx` tuned if needed (it's AP1's file tonight) – but keep its exports and props.
- Contrast ≥ 4.5:1 for all text; tap targets ≥ 44px.
- Journey `look.cjs`: on Inbox, Diary and a customer page the header's computed font isn't Barlow for body text, the tab bar is fixed with a translucent background, and the current tab has `aria-current`.
**Touches:** `src/app/globals.css`, `src/app/(engineer)/layout.tsx` (if fonts load there), `src/components/inbox/tabs.tsx`, `src/components/inbox/status-bar.tsx`, `src/components/inbox/new-job-button.tsx`, `src/components/ui/grouped.tsx`, new `scripts/uat-journeys/look.cjs`.

### AP2 · Diary and a day
**Flag:** none · **Model:** opus
**Why:** the Diary is the screen Gary lives in. It should read like a calendar app's list: days as groups, jobs as rows.
**Done when:**
- Diary (`jobs/page.tsx`): "Today" first as a `Group` of job rows (time on the left, name and address, ›); then "Next two weeks" as one group per day with its areas in the heading ("TUE 22 DEC · SE12 · SE3") and up to 3 rows then "+ N more"; free days are one quiet row "Free – add a job". "Still to sort" is one `FoldRow` with a count.
- Day page (`jobs/day/[date]`): the day's jobs in order as rows, a one-line summary ("6 jobs · about 38 min driving · home by 4:30"), the map folded, "+ Add a job" as the one primary button at the bottom.
- Smart default: the Diary opens scrolled to today; a past day says "Done" with a green tick per finished job.
- Height budget: Diary ≤ 2 screens, a day ≤ 1.5 screens on the demo.
**Touches:** `src/app/(engineer)/inbox/jobs/page.tsx`, `src/app/(engineer)/inbox/jobs/day/[date]/page.tsx` and its local components, diary journeys (selectors only).

### AP3 · Inbox and the job page
**Flag:** none · **Model:** opus
**Why:** this is where the money comes in. The job page has grown buttons and panels for every stage.
**Done when:**
- Inbox list: groups (Urgent · Big jobs · To call back · Waiting on them) as `Group`s with their counts in the heading; rows keep the coloured pipe on the left. Same order, flags and folds as now.
- Job page (`inbox/[id]`): top block is who, what and where in three lines; then the one action for its stage as `primaryBtn` (Call back → Book it → Job complete), the second choice as `secondaryBtn`; everything else (notes, photos, history, people, more options) in `FoldRow`s below. The progress line stays.
- Smart default: after a call-back, "Book it" opens with the day they mentioned if the message names one ("Thursday", "tomorrow"), otherwise the best fit.
- Smile: "Booked ✓ – we've texted Linda" style confirmations stay one line, in green.
- Height budget: Inbox ≤ 2.2 screens fresh; the job page ≤ 1.5 screens before any fold is opened.
**Touches:** `src/app/(engineer)/inbox/page.tsx`, `src/app/(engineer)/inbox/[id]/page.tsx` and its local components (not `book/`), `src/components/inbox/bits.tsx` (row look only), inbox and job-page journeys (selectors only).

### AP4 · Customers and a customer
**Flag:** none · **Model:** sonnet
**Done when:**
- Customers hub: search at the top, then "Recent", then "Landlords and agents", then "Everyone" (letter-by-letter like Add a job), as `Group`s.
- A customer: a header block (name, phone and text buttons as two equal tinted buttons, address); then "Next job", "Homes" (one row per property with its next check date), "Paperwork" (last 3 then "All"), "Money" (owed, last paid) as groups; notes and history folded.
- A property page the same pattern: appliances as rows, certificates as rows, the gas rate tool folded.
- Smart default: a landlord with one property opens straight on the property's next due check.
- Height budget: hub ≤ 1.5 screens; customer ≤ 1.3; property ≤ 1.5.
**Touches:** `src/app/(engineer)/inbox/customers/*`, property pages under it, customer journeys (selectors only).

### AP5 · Paperwork: certificates, invoices, documents
**Flag:** none · **Model:** sonnet
**Done when:**
- Paperwork hub: three rows (Gas safety records, Invoices, Documents) each with a value on the right ("2 to finish", "£340 owed"), then "Recent" (last 5 across all three).
- Each list: "To finish" then "Sent" groups, 10 rows then "Show all"; the date filter is one compact row.
- New certificate and new invoice pickers: pick customer → home → done, each a short list, with the obvious one preselected.
- An invoice: lines as rows, totals at the bottom in big numbers (VAT and CIS worked out in words), Send as the one primary button.
- Smile: a paid invoice gets a green "Paid ✓ 12 Dec" in place of the amount owed.
- Height budget: hub ≤ 1.2 screens; lists ≤ 1.7; an invoice ≤ 1.5.
**Touches:** `src/app/(engineer)/inbox/paperwork/*`, `certificates/page.tsx`, `certificates/new/*`, `invoices/page.tsx`, `invoices/new/*`, `invoices/[id]/*`, `documents/*` (not the certificate form itself), paperwork journeys (selectors only).

### AP6 · More and settings
**Flag:** none · **Model:** sonnet
**Done when:**
- More (`/inbox/more`): grouped like a phone's Settings – "Your business" (Business details, Your days, Answerphone), "Work" (Contract work, Prices, Stock if on), "Help" (Ideas and feedback, Refer a friend), then Log out as plain red text at the bottom. Each row shows its state on the right ("Complete ✓", "7 a day from 9am", "On").
- Every settings page uses `Group`s with the label on the left and the value or control on the right, a footnote explaining anything non-obvious, and Save as the one primary button (or saves as you change, with "Saved ✓").
- Contract work list and a contract page follow the same pattern (weeks as rows with paid/short on the right).
- Height budget: More ≤ 1.3 screens; each settings page ≤ 1.5.
**Touches:** `src/app/(engineer)/inbox/more/*`, `settings/*`, `contracts/*`, `referrals/*`, `feedback/*`, their journeys (selectors only).

### AP7 · Booking: Book it, New job, Add a job
**Flag:** none · **Model:** opus
**Why:** booking is the most-used flow and has three entry points that look different.
**Done when:**
- The three screens share one look: who (one line, "Change"), what (job kind as chips, the usual one preselected), when (a week strip of day tiles with free/busy dots, then time chips, the best one preselected), then **Confirm booking** as the one primary button with "Text them the booking" as a switch above it.
- Add a job: + New customer as a secondary button, then Waiting in your inbox, Recent and the letter grid as `Group`s.
- Smart default: the usual length for that job kind and the engineer's start time; on a day with jobs, the slot that adds the least driving is preselected and labelled "least driving".
- Smile: after booking, one green line "Booked for Tue 22 Dec, 9am ✓" with "See the day" and "Back to the diary".
- Height budget: Book it ≤ 1.3 screens; New job for a regular ≤ 1.2, for someone new ≤ 1.8; Add a job ≤ 1.5.
**Touches:** `src/app/(engineer)/inbox/[id]/book/*`, `jobs/new/*`, `jobs/day/[date]/add/*`, booking journeys (selectors only).

### AP8 · Route day and a stop
**Flag:** none · **Model:** sonnet
**Done when:**
- Route day: the next stop as the one big block (address in large type, Directions as primary, Done · No access · Later as three equal buttons); "PMs on your way" as one `FoldRow`; then "Then" as a `Group` of rows; the map and results folded; the earned total in the header in big numbers for contract days.
- A stop page: address, job type and job ref in a header block; Done / No access as the two choices; notes and earlier attempts folded.
- Route lists (`/inbox/route`): one row per list with "3 to go" on the right; paste a new list as a nested page.
- Smart default: after Done, the next stop slides into place with "Next: 14 Elm Road – 6 min".
- Height budget: everything above "Then" fits one screen even on a contract day with an AM warning; a stop ≤ 1 screen.
**Touches:** `src/app/(engineer)/inbox/route/*`, route journeys (selectors only).

---

### (Run 8 bar, kept for reference)

> **Run 8 – done 21 Dec 2026 (UX1–UX6 merged).** Six jobs, each on its own screens so they don't clash: UX1, UX2, UX3, UX4, UX5, UX6. Each builder also follows the **UX bar** below. Started from `docs/overnight-jobs.txt`.

### The UX bar (every UX job)
Written for a plumber who doesn't love tech, on a phone, often with dirty hands.
- **One screen's job is obvious in 3 seconds.** The title says what it is, the one main action is the biggest thing, and everything else is smaller or folded.
- **Height budget.** Measured at 390×844 in the demo, the page is within the budget the job gives. It's checked by a journey: `document.body.scrollHeight / 844`.
- **Fold, don't delete.** Rarely used things go in a row that opens in place (the `Fold` pattern on the Diary's "Still to sort": title, one-line sub, count, ›) or a nested page with a back link named after where you came from.
- **Lists are rows, not cards.** One white card with dividers; each row is about 60px with a bold first line, a dim second line and a ›. Show 10–12, then "Show all N".
- **Tap targets at least 44px**, words not icons, no jargon (say "gas safety check", not "LGSR", on screens Gary sees).
- **Nothing changes behaviour** apart from layout and wording unless the job says so. All existing journeys must still pass; update a journey's selector only when a thing moved, never to weaken a check.
- Screenshots at 375px before and after go in the PR.

### UX1 · Add a job: find anyone fast
**Flag:** none · **Model:** sonnet
**Why:** Day → + Add a job lists every customer A–Z, which is right but 4–5 screens long.
**Done when:**
- Recent customers (the 8 most recently used) come first, then "Everyone A–Z".
- A slim A–Z letter bar jumps to that letter. Letters with nobody are greyed out. It sticks to the side or the top as you scroll.
- The search box stays at the top. Typing still filters (unchanged).
- "Waiting in your inbox" keeps its first 5 plus "Show all".
- Height budget: the page up to the A–Z list fits in 1.5 screens.
**Touches:** `src/app/(engineer)/inbox/jobs/day/[date]/add/page.tsx`, `scripts/uat-journeys/add-to-day.cjs`.

### UX2 · New job: one screen for a regular, two for someone new
**Flag:** none · **Model:** sonnet
**Why:** the New job form is about 3 screens: address boxes, What, When, contact and notes.
**Done when:**
- For a new customer, the address starts as the postcode finder only. "Enter it myself" opens the boxes (same `AddressBoxes` behaviour, just folded).
- When a saved customer is picked and they have one property, it's chosen and shown as one line with "Change".
- "When" shows Today · Tomorrow · Pick a date · Not booked yet as one row of chips. The slots appear once a day is picked.
- The text-confirmation tick sits next to the Confirm booking button, not in its own card.
- Height budget: a regular customer is at most 1.3 screens; a new customer at most 2.
**Touches:** `src/app/(engineer)/inbox/jobs/new/page.tsx`, `when-helper.tsx`, `scripts/uat-journeys/new-job.cjs` (selectors only).

### UX3 · Business details as a short checklist
**Flag:** none · **Model:** opus
**Why:** Business details is one long form (21 boxes, about 3 screens). It's filled once, then hunted through to change one thing.
**Done when:**
- `/inbox/settings/business` becomes a hub with four rows, each with a tick when complete: **Your business** (name, address, phone, email), **Gas Safe** (number and categories), **Getting paid** (bank details, payment terms, VAT), **Logo**.
- Each row opens its own short page that saves only its own fields and goes back to the hub with "Saved ✓".
- The same server rules as now, split per section.
- Anything that says "fill in your business details" links to the first incomplete section.
- Height budget: the hub fits on 1 screen; each section on at most 1.5.
**Touches:** `src/app/(engineer)/inbox/settings/business/*` (new section pages), `src/server/business.ts` (per-section save, same validation), journeys that fill business details (selectors only).

### UX4 · Inbox cards: same information, less scrolling
**Flag:** none · **Model:** sonnet
**Why:** each enquiry card is about 100px, so 20 enquiries is about 3 screens. Gary scans this list more than any other.
**Done when:**
- Cards are about 25% shorter: the name and travel minutes on one line, the message on one line (truncated), then flags, area and time on one line.
- The section headings (Urgent · Big jobs · To call back) become sticky as you scroll.
- "Show all" for To call back is unchanged.
- No change to order, flags or what's shown – layout only.
- Height budget: the demo inbox at most 2.6 screens (from 3.9 after journeys, 2.8 fresh).
**Touches:** `src/app/(engineer)/inbox/page.tsx`, `src/components/inbox/bits.tsx`.

### UX5 · A customer at a glance
**Flag:** none · **Model:** opus
**Why:** a customer's page (e.g. a landlord with several properties) runs to 2 screens or more, with properties, jobs, records and invoices one after another.
**Done when:**
- The top shows the name, type and Call / Text / Directions, then one line: "3 properties · next check due 21 Dec · £120 owed".
- Below that, four folded rows with counts (Properties · Jobs · Gas safety records · Invoices), each opening in place with its own rows. The section with something due or owed is open by default.
- The main action is "+ New job" (unchanged destination).
- Height budget: at most 1.3 screens folded.
**Touches:** `src/app/(engineer)/inbox/customers/[id]/page.tsx` and its hub component, customer journeys (selectors only).

### UX6 · Route day: the next stop and nothing in the way
**Flag:** none · **Model:** sonnet
**Why:** the run screen is about 3 screens: the AM clock, the next stop, "PMs on your way", the map, then a list of 24.
**Done when:**
- The next stop card stays first.
- "PMs on your way" shows 2, then "+ N more".
- The map is folded behind "Map ›" (closed by default on phones, open from 768px up).
- "Then" rows are 52px, with the slot badge and ETA on one line.
- The download and "Finished" rows go into one folded "Results" row at the bottom.
- Height budget: everything above "Then" fits on 1 screen.
**Touches:** `src/app/(engineer)/inbox/route/[id]/page.tsx`, `scripts/uat-journeys/route-day.cjs` and `contract-work.cjs` (selectors only).

> **Run plan (11 Dec 2026)** – **Run 6 (simplify + rounds):** U3 quick wins and SR1 service days together (they don't overlap), then SR2 once SR1 is merged. **Run 7:** SR3 (Tasks 1–5 can start now; Task 6 after SR2).
>
> **Run plan (6 Dec 2026)** – Matt starts runs by job ID; builders take only what they're given.
> - **Run 1:** D2 share, W3 notebook website, G5 fault codes, J2 add a job yourself.
> - **Run 2 (diary):** C3 reminder the day before, C4 on my way, C5 phone calendar, C6 today's order.
> - **Run 3 (go-live safety):** S5 security headers, S7 real timers, S8 dependency updates, T3 Monday text. (S6 needs Matt's error-tracking account first.)
> - **Run 4 (real phones):** T1 – once Gary agrees to divert his mobile.
> - **Run 5 (after the pilot starts):** Q1 quotes and deposits, V1 talk the record in, M2 pass a job to a mate.

### U3 · Simplify – quick wins
**Flag:** none (fixes) · **Plan:** `docs/superpowers/plans/2026-12-11-u3-simplify-quick-wins.md` – follow it task by task.
**Why:** review 11 Dec as a plumber who doesn't love tech: the job page says things twice, the floating + covers cards, phone numbers show as +44, the answerphone switch is in two places.
**Touches:** job page, inbox page, More, Book it header, `src/domain/job-title.ts`, journeys.

### SR1 · Service days (rounds)
**Flag:** `serviceRounds` · **Plan:** `docs/superpowers/plans/2026-12-11-sr1-service-days.md` – follow it task by task.
**Why:** Gary tries to work in rounds but does it by hand. About 7 services a day; landlord checks in batches. Next year's visit lands on the round day for that area.
**Touches:** settings types, `src/domain/rounds.ts`, `src/server/rebook.ts`, new Service days page, demo seed.

### SR2 · Offer the round slot by text
**Flag:** `serviceRounds` · **Needs:** SR1 · **Plan:** `docs/superpowers/plans/2026-12-11-sr2-offer-a-slot.md` – follow it task by task.
**Why:** customers are happy to be offered a day and a time slot. YES books it, OTHER gets two choices, no reply → one nudge → "Not answered" list. One text per landlord for all their properties.
**Touches:** `src/server/reminders.ts`, `src/server/sms.ts`, new `src/server/round-offers.ts`, migration 0026, Jobs tab Due soon.

### SR3 · Round map, driving times and "Fill this day"
**Flag:** `serviceRounds` · **Needs:** SR1 (Tasks 1–5); SR2 for Task 6 · **Plan:** `docs/superpowers/plans/2026-12-12-sr3-round-map-and-fill.md` – follow it task by task.
**Why:** Matt, 12 Dec: "a map of the rounds per day and driving time between each one". Each round day gets a page: map with numbered stops (OpenFreeMap, free), road minutes between stops (OpenRouteService free key; estimate if missing), Directions per stop, "Tidy the order". The Jobs tab lists coming round days; Service days gets a customer map. It also gives live engineers real travel times instead of the SE12 demo table.
**Matt:** optional – free key from account.heigit.org → Render env `OPENROUTESERVICE_API_KEY` (+ `OPENROUTESERVICE_URL`), and `GEO=live`. Without them the demo shows realistic fake times and live shows "about" times.
**Touches:** `src/providers/geo/`, `src/server/geo.ts`, `src/domain/route.ts`, new day page, Jobs tab, Service days page, CSP, migration 0027, `maplibre-gl`.

### SR5 · Real roads on the round map
**Flag:** `serviceRounds` · **Needs:** SR3 · **Plan:** `docs/superpowers/plans/2026-12-14-sr5-real-roads.md` – follow it task by task.
**Why:** Matt, 14 Dec: "The route planner is as the crow flies – this doesn't work so well in London." The map line follows the roads (ORS Directions, one call per day, cached), leg times come from that route, London traffic is added (Assumed +30%, setting on Service days), London estimates are slower, and with no road data the line is dashed and says so. The demo stops pretending its estimates are road times.
**Matt:** for road times, Render needs `GEO=live`, `OPENROUTESERVICE_API_KEY` and `OPENROUTESERVICE_URL=https://api.heigit.org/openrouteservice`.
**Touches:** `src/domain/route.ts`, `src/providers/geo/*`, `src/server/geo.ts`, `src/server/round-day.ts`, `round-map.tsx`, day page, Service days page, migration 0028.

### SR4 · "You're in Lee on Tuesday" (later)
When a breakdown comes in from an area with a round day this week, suggest booking it then.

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

### D2 · Share invoices and records from the phone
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

### I4 · Prices that depend on travel
**Flag:** `invoices` (existing)
**Done when:** quick-add items have **no fixed price** – the price box is empty and focused, showing "last time: £X" for that item (and that customer) as a hint only; Gary can still set a usual price if he wants. Bank transfer only (no card links). Tests.
**Touches:** `src/domain/invoices.ts`, invoice pages.

### X1 · Accountant export
**Flag:** `invoices` (existing)
**Done when:** Money page → **Send to my accountant**: pick a month or a tax year (6 Apr–5 Apr) → CSV of invoices (number, date, customer, job address, total, paid date, status) + a one-page PDF summary (invoiced, paid, unpaid); download or email to the accountant's address saved in Business details. Monthly totals on the Money page (like GasApp).
**Touches:** invoices server/pages, Business details.

### F1 · WhatsApp in the simulator (fake provider only)
**Flag:** `whatsapp`
**Done when:** the simulator can send a WhatsApp message (text, optional photo) as a customer; it becomes an enquiry like a text message, labelled "WhatsApp", with photos attached; replies show as WhatsApp in the outbox. No real WhatsApp/Meta connection.
**Touches:** `src/app/admin/sim`, `src/server/sim.ts`, providers (fake), inbox labels.

---

### Z1 · Remote troubleshooting – sort it by phone, safely
**Flag:** `remoteFix` (demo on, live off)
**Needs:** G5 (fault codes), D2
**Why:** lots of breakdown calls are things the customer can put right themselves (low pressure, a tripped boiler, a frozen condensate pipe, the timer, no gas credit). Gary wants to talk them through it from the van – but **safety comes first, every time**, and only things a householder is allowed to do.
**Done when:**
- A **Troubleshoot** button on any breakdown / no-heat enquiry opens a step-by-step guide Gary follows while on the phone or by text. One question per screen, big Yes / No / Not sure buttons, a progress line, and **Back**.
- **Safety gate first, always (can't be skipped):**
  1. "Can they smell gas?" → **Stop.** Shows and texts: "Please don't use switches or flames, open windows, turn off the gas at the meter if you can, leave the property and call the National Gas Emergency Service on 0800 111 999 now." Marks the enquiry 🔴 gas.
  2. "Is a CO alarm sounding, or does anyone have headaches, dizziness or sickness that eases when they go outside?" → **Stop.** "Turn the boiler off, open windows, get everyone outside, call 0800 111 999 – and 999 or NHS 111 if anyone feels unwell." Marks 🔴.
  3. "Any water leaking from the boiler, scorch marks, or burning or electrical smells?" → "Please switch it off at the fused spur and don't use it – Gary will come out." Visit needed.
  4. "Is anyone vulnerable without heating (elderly, baby, unwell)?" → flags priority and offers to book today.
- **Then the common faults, user-level checks only** (from manufacturers' *user* guides, never service manuals): gas supply (do other gas appliances work? prepay meter credit?), power to the boiler, thermostat and timer settings, **low pressure** (gauge below 1 bar → topping up with the filling loop, only if they're comfortable; text has the steps and "stop if unsure"), **reset** (one reset only; if it locks out again → visit), **frozen condensate pipe** (cold weather + gurgling / fault code → pour warm, not boiling, water along the outside pipe), radiator bleeding, hot water but no heating / heating but no hot water. Uses the fault code from G5 when there is one to jump to the right branch.
- **Never** suggests removing the boiler cover, touching gas valves or parts, or anything that needs a Gas Safe engineer; every customer text ends "If you're unsure at any point, stop and leave it for Gary."
- **Polite texts at each step** (one tap, editable before sending, from his business number, never to opted-out numbers), e.g. "Hi Sam, it's Gary. Could you check the pressure gauge on the front of the boiler – is the needle below 1? A photo is fine too." Customer replies and photos land on the enquiry.
- **Outcome:** Fixed by phone (optional note; customer gets "Glad that's sorted – any problems, just reply here") · Visit needed (straight into booking with notes of what's been ruled out and parts to bring) · Unsafe – switched off (warning note recorded; prompts a warning notice R3 at the visit). Everything Gary saw and sent is kept on the enquiry as a timeline.
- **Gary approves the wording:** the step texts live in one file (`src/domain/troubleshoot.ts`) with a plain-English review list; add a question for Gary: "Please read the troubleshooting steps – anything you'd change or never ask a customer to do?"
- Tests: the safety gate always comes first and gas/CO answers always end the guide with the emergency text; no step reachable without passing it; opted-out numbers get nothing; demo journey runs a low-pressure fix and a gas-smell stop.
**Touches:** new `src/domain/troubleshoot.ts`, new `src/server/troubleshoot.ts`, enquiry page + new `/inbox/[id]/troubleshoot`, templates, `data/gary-questions.json`, journeys.

### Z2 · Fault finder for Gary on the job (Kepner-Tregoe, AI-assisted)
**Flag:** `faultFinder` (demo on, live off)
**Needs:** Z1 (shares the safety gate and wording), G5
**Why:** Z1 helps the *customer* by phone. On site Gary needs his own, engineer-level helper: a calm structure that narrows a stubborn fault down fast. Matt likes **Kepner-Tregoe problem analysis**; it runs behind the scenes – Gary just answers short questions.
**Done when:**
- A **Fault finder** button on each job (Jobs tab, enquiry page) and on the Paperwork hub's tools (for a job not in the app). It opens pre-filled with what we know: make/model (data badge / customer), fault code (G5), what the customer said, what Z1 already ruled out.
- **Safety first (engineer version), can't be skipped:** gas escape / smell, CO, signs of spillage or scorching → stop: follow the Gas Industry Unsafe Situations Procedure, make safe, and go straight to a **warning notice** (R3) pre-filled with what was found.
- **KT steps, as plain questions (one screen each, tap answers or speak – V1 when built):**
  1. *State the problem* – "What should it do, and what is it doing?" → one-line deviation, e.g. "Greenstar 30i: no CH, HW fine, EA after 3 ignition attempts".
  2. *IS / IS NOT* – What (CH vs HW, which zone), Where (which part, which radiators), When (since when, every time or now and then, after frost / power cut / top-up / other work), Extent (how often, pressure dropping how fast). The helper asks the **most useful next question**, not all of them.
  3. *What's different / what changed* – recent work, new controls, weather, parts fitted.
  4. *Likely causes* – ranked, each with **why it fits the IS / IS NOT and why the others don't**, and the **quickest, cheapest test first** (e.g. "Check inlet working pressure before suspecting the gas valve").
  5. *Test and record* – Gary taps the result; the list re-ranks. When one cause explains every IS and IS NOT, it's marked **most likely**; Gary confirms the fix.
- **Never** gives step-by-step gas procedures; it points to the **manufacturer's service instructions** ("see the service procedure section in your manuals app") and says what to check, not how to dismantle. Gary decides; wording says "likely" and "test", never "diagnosis".
- **Output, no retyping:** the problem statement, tests and fix become the job note; parts go onto the invoice as lines; defects and remedial work fill the gas record; if unsafe, the warning notice. A one-tap polite text to the customer: "Found it – the condensate trap was blocked. All sorted and working safely now."
- **Gets cleverer for Gary:** confirmed fixes are kept per make/model in his own history and shown first next time ("Last 2 times on a Greenstar 30i with EA: blocked condensate").
- **AI behind an `Advisor` interface:** a rules-based fake in demo and tests (canned KT flow for 6 common faults); real AI only when Matt adds an AI provider key in Render (Assumed: Anthropic API). The AI gets the job facts but **no customer names, phone numbers or addresses**. No signal → the same KT form works without suggestions and syncs later.
- Tests: safety gate first; personal details never sent to the advisor; KT re-ranking with the fake; outputs land on note, invoice and record.
**Touches:** new `src/domain/kt.ts`, `src/server/fault-finder.ts`, `src/providers/advisor/` (fake + Anthropic), job / enquiry pages, Paperwork hub, record and invoice pre-fill, migration for saved fixes.

## Ready once its "Needs" are merged

### C7 · Several properties, one visit (landlords)
**Flag:** `bookIt` · **Needs:** C1
**What Gary gets:** when booking a landlord, **Add another property** lets him book several addresses for the same landlord on the same visit (e.g. four flats on one street), with one confirmation text to the landlord listing them all.
**Done when:** a booking can hold 1–10 addresses (each with its own postcode); the job list shows "4 properties"; total length = per-property length × count (Assumed: 45 min each for certificates); cancel/change applies to the whole visit; tests for one and several properties.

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

## Next – killer features (after the pilot starts; build in this order)

### Q1 · Boiler quote in 10 minutes, deposit to book
**Flag:** `quotes`
**Needs:** G4 photos (done), D2
**Done when:** from a big-job enquiry, Gary taps **Make a quote**: the customer's photos and data badge are shown; he picks up to three options (Good / Better / Best – boiler make and model, warranty years, price incl. fitting, typical install days) from a short list he can edit, adds notes, and sends. The customer gets a private link (same style as documents) showing the three options side by side with what's included, chooses one, picks an install date from Gary's free all-day slots (G3), and pays a deposit (amount set by Gary, default £200) by bank link – **Assumed:** pay-by-bank provider behind a `Payments` interface with a fake in demo; real provider chosen by Matt. Accepting creates the booking and a draft invoice with the deposit marked paid. Quotes expire after 30 days (editable); "Quote viewed" and "Accepted" show on the enquiry. Tests for totals, expiry, double-accept, deposit paid → booking.
**Touches:** new `src/server/quotes.ts`, `src/domain/quotes.ts`, enquiry page, public `/q/[token]` page, `src/providers/` (Payments), migration.

### V1 · Talk the record in
**Flag:** `voiceRecord`
**Needs:** R5 (done)
**Done when:** a mic button on each gas safety record step (details, appliance, installation checks). Gary speaks, e.g. "Kitchen, Worcester Bosch Greenstar 30i, combi, room sealed, 20 millibar, flue pass, spillage pass, safe to use", and the matching fields fill in, highlighted so he can check them before saving. Uses the browser's speech recognition where available (no audio leaves the phone) and the existing rules-reader style parser – no AI call needed for the pilot. Never ticks a safety answer it didn't clearly hear; anything unsure is left blank and listed ("Didn't catch: CO reading"). Works one appliance at a time. Tests for the parser with 30 spoken examples (numbers in words, "mil-ibar", "pass/fail", makes and models).
**Touches:** certificate step pages, new `src/domain/spoken-record.ts`, a small client mic component.

### M2 · Pass a job to a mate
**Flag:** `passJob`
**Needs:** J2
**Done when:** on any enquiry, **Pass to a mate**: Gary picks from his mates list (name + mobile, added once in Settings) and optionally a referral fee note. The mate gets a text with the job summary (no customer phone or address until they accept) and a link; **Accept** reveals the details, texts the customer "Gary's fully booked, so he's passed you to {mate}, a Gas Safe engineer he trusts – they'll call you shortly", and marks the enquiry "Passed to {mate}" in Gary's inbox. Decline or no reply in 2 hours → back to Gary. The mate's link page invites them to try Plumbers Mate (that's the growth loop) – no account needed to accept. Customer consent: the first reply text already says we may pass them to a trusted engineer (add that line). Tests for accept/decline/timeout and that no personal details leak before accept.
**Touches:** enquiry page, settings (mates), new `src/server/handoff.ts`, public accept page, templates, migration.

### E2 · Use the phone's own apps (Messages, WhatsApp, email, phone, maps)
**Flag:** `phoneApps` · **Plan:** `docs/superpowers/plans/2026-12-07-e2-phone-apps.md` – follow it task by task.

### N2 · App layout part 1: five tabs, grouped Inbox, the job page as a flow (and remove the fault finder)
**Plan:** `docs/superpowers/plans/2026-12-07-n2-n3-app-layout.md`, Tasks 1–4. Do these before anything else in Ready.

### N3 · App layout part 2: Jobs today first, Customers hub, Paperwork start/finish/find
**Needs:** N2 · **Plan:** same file, Tasks 5–8.

## Next – job hub (Gary's ideas, 7 Dec 2026: other trades, guests, surveyors, stakeholders)
Direction: one job page that everyone on a job can use; every guest who sees it is a potential customer (growth loop), with a reward for the engineer who introduced them. Build after the pilot is live, in this order.

### L1 · Job link and guests (another trade on Gary's job)
**Flag:** `jobGuests` · **Plan:** `docs/superpowers/plans/2026-12-07-l1-job-link-guests.md` – follow it task by task.

### L2 · Referral rewards (affiliate kickback)
**Flag:** `referrals` · **Needs:** L1 · **Plan:** `docs/superpowers/plans/2026-12-07-l2-referral-rewards.md`.

### L3 · Surveys and materials lists in
**Flag:** `surveysIn` · **Plan:** `docs/superpowers/plans/2026-12-07-l3-surveys-in.md` – follow it task by task.
Built on best-guess answers (works orders from letting agents and a housing association, PDF / photo / pasted text, no prices filled in). **Add these as Assumed questions for Gary:** "Who sends you surveys and materials lists?", "Do they come as email with a PDF, a portal, or photos?", "Do you price them or work to their rates?", "Could you forward 2–3 examples with names and numbers removed?", "Who's the right person you mentioned?"

### L4 · Trades and stakeholders on a job
**Flag:** `jobTasks`, `jobViewers` · **Needs:** L1 · **Plan:** `docs/superpowers/plans/2026-12-07-l4-trades-and-stakeholders.md`.
Built on best-guess answers (the engineer who creates the job owns and pays; guests and viewers free; one-off jobs; who-sees-what table in the plan). **Add as Assumed questions for Gary:** "Who should pay when several trades share a job?", "What should a landlord, agent, council, solicitor or estate agent be able to see?"

## Later – low priority (builders: don't pick these unless Matt starts one by ID)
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
- B4 · Next boiler service pencilled in automatically – combined PR `night2`
- C9 · Find a customer fast – combined PR `night2`
- J1 · Find jobs and paperwork by date – combined PR `night2`
- W2 · A website that wins the job (after W1) – combined PR `night2`
- Y1 · Little things that make it a pleasure (engineer app) – combined PR `night2`
(Open pull requests are the source of truth: see GitHub → Pull requests.)

## Not building (and why)
- (Reversed 30 Nov 2026: invoices and gas certificates are now top priority – see P/R/I jobs in Ready.)

## Done
- A2 · Address finder (postcode lookup) and "same address"
- B2 · Website quick fixes
- B3 · "How did you hear about Gary?"
- C2 · This week's jobs
- C8 · Customers that fit the trade (walkthrough fixes)
- D1 · Proper PDF engine (shared by certificates and invoices)
- E1 · "Seen before" note for repeat customers
- G1 · "Copy to GasApp"
- G2 · Inbox order and "big job" as Gary wants it
- G3 · Job lengths and an all-day slot for installs
- G4 · Ask for boiler photos in the first reply
- H1 · Check that calls and texts really come from the phone company
- I1 · Invoices
- I2 · Chase unpaid invoices
- I3 · Invoice that looks like a proper invoice
- M1 · One "More" tab for Hours and paperwork (replaced by the Paperwork and Settings tabs)
- N1 · Navigation that does what it says
- P1 · Business details and documents
- P2 · Customers and properties
- R1 · Landlord gas safety record (CP12)
- R2 · Homeowner gas safety record and boiler service record
- R3 · Gas warning notice
- R4 · Certificate due reminders
- R5 · Gas safety record that looks like the real thing
- U1 · Three safety fixes from the 3 Dec audit
- W1 · Website fixes from the 4 Dec review
- Phase 1 enquiry capture, working hours, voicemail reader, simplification quick wins, demo week of 30 example enquiries, one-engineer demo, CI checks, feature flags, agents in GitHub.
- **Big job alert** (`bigJobAlert`) – PR #5.
- **A1** Safety-first inbox order – PR #10.
- **B1** Google review request (`reviewRequest`) – PR #9. **Gary doesn't want review texts (1 Dec)** – leave `reviewRequest` off for him; keep for other engineers.
- **C1** Book it (`bookIt`) – PR #8.
- Questions & ideas page for Gary (`feedback`) – PR #7.
