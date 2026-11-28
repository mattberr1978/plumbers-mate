# Plumbers Mate: Phase 1 Design ("Never miss a job")

_28 Nov 2026 · Status: draft for approval_

## Intent and why
Gary (Gary Gas, Lee SE12) is a fully qualified, Gas Safe registered engineer. He services council boilers for T Brown from early morning until about 3pm on weekdays. That work is high volume but low paid. He wants to build a **private customer base**: services, landlord gas safety certificates, breakdowns, small plumbing jobs and **boiler installs**. His private-work window is after 3pm on weekdays, plus weekends if he chooses.

Most private enquiries will arrive while he's on council jobs and can't answer. Phase 1 makes sure every enquiry is captured, the customer gets an immediate acknowledgement, and Gary gets one clear list at 3pm. The list is ranked by urgency and **van travel time from Lee**, so he can decide quickly who to ring back.

Gary is customer 1. The longer-term goal is a **small subscription product** for one-man-band gas engineers, especially engineers like Gary who are going independent from employed or contract work. Gary has many contacts in the trade. Phase 1 must therefore be built as a product that can take more engineers, not as a one-off for Gary.

## Goals
1. Every phone call, web form enquiry and install request ends up in one inbox. None is lost.
2. Every caller or form submitter gets an instant SMS: "Gary will call you back after 3pm."
3. Gary sees a mobile-friendly list showing job type, urgency, postcode area, estimated van travel time from his base, the caller's message (audio and transcript) and any photos. It offers one-tap **Call** and one-tap **polite decline**.
4. Boiler install enquiries collect enough detail (photos and property facts) for Gary's callback to be close to a quote.
5. Gary has a simple public website that builds trust and drives calls and enquiries.
6. The system is multi-tenant: a second engineer can be onboarded by configuration (their own number, site, base postcode and branding), without code changes.

## Non-goals (Phase 1)
- No self-booking or diary slots for customers. This was explicitly chosen: London van travel is unpredictable, so Gary decides by calling back.
- No AI conversational receptionist. Callers use a keypad menu and voicemail. A conversational receptionist may come later.
- No quoting or prices given automatically.
- No invoicing, payments, stock or accounting. Those are later phases.
- No subscription billing or self-serve sign-up yet. Engineer 2 is set up by hand.
- No native iOS or Android app.

## Anti-goals (failure even if it "works")
- Promising customers something Gary can't keep, such as "we'll be there in an hour", while he's on a council job.
- Giving any gas safety advice beyond a fixed safety message. For a suspected gas leak, callers are told to ring the **National Gas Emergency number 0800 111 999** immediately.
- Gary having to spend time setting up or fiddling with it. If it isn't quicker than his phone's voicemail, it has failed.
- Building something so tailored to Gary that customer 2 means a rewrite.

## Constraints
- Gary uses it on his phone, often in a van, with little time. Everything he needs is reachable in 1–2 taps.
- UK only. Business numbers are UK mobile (07) numbers, so one number handles both voice and SMS. They need proof of business address. SMS goes to UK mobiles.
- GDPR: callers are told the call is recorded. There is a privacy notice on the site. Data is stored in a UK or EU region. Recordings and photos are deleted after a set period (my call: 12 months; adjustable).
- Gas Safe: his registration number and the Gas Safe logo/branding appear on the site and in Google listings according to Gas Safe's rules for registered businesses.
- Low running cost for the pilot (aim under about £30/month for Gary's usage).
- Matt is the developer, using Claude to build. Choose mainstream, well-documented tools.

## Approaches considered
1. **Stitch existing tools together** (a phone service, an online form tool, a spreadsheet inbox and automation links). This is the fastest, but almost none of it carries over to a sellable product. Rejected because the subscription goal needs it to grow into a product.
2. **Our own small web app (chosen).** One codebase covers the public website, the phone/SMS handling, the install-photos page and Gary's inbox, with multi-tenant data from day one. It takes 2–4 weeks part-time and becomes the core of the product.
3. **Option 2 plus an AI voice receptionist.** This gives callers a more natural experience, but costs more per call, takes longer to build and has more ways to go wrong (pricing, safety advice). Deferred until the basics are proven with Gary.

Matt picked **option 2**.

## Decided in conversation
- When Gary can't answer: capture the details, send an SMS acknowledgement, and Gary calls everyone back after 3pm. Customers don't self-book.
- The enquiry's location matters. The postcode is captured and travel time is estimated.
- Boiler installs are an explicit job type with their own information-gathering flow.
- Gary is fully qualified and Gas Safe registered. The site leads with that.
- One UK mobile business number per engineer for calls and texts.
- Twilio is stubbed for now: everything must be testable in demo mode, with no external accounts.

## Design

### 1. Phone line (per engineer)
- Each engineer gets **one dedicated UK mobile (07…) number** from a phone/SMS provider. It is used for calls, outgoing SMS and incoming SMS replies. (Decided by Matt: 020 numbers can't send texts on Twilio, and one number is simpler for customers.) My call on the provider: **Twilio**. Gary can forward his existing business number to it if he has one.
- **Ring-through first.** The call rings Gary's mobile for about 20 seconds. Gary hears "Gary Gas enquiry – press any key to take it". This prevents his own voicemail from swallowing the call. If he presses a key, it's a normal call; the call is logged only and nothing is recorded. If he doesn't answer, or if it's outside his set "answering hours", the menu below runs.
- **Menu:** "Thanks for calling Gary Gas, Gas Safe registered engineer. If you smell gas, hang up and call 0800 111 999 now. Gary is on a job. Press 1 for no heating or hot water, 2 for a boiler service or landlord gas safety certificate, 3 for a new boiler or boiler quote, 4 for other plumbing, or 5 for anything else."
- The caller then leaves a voicemail: "Please say your name, your postcode, and briefly what's wrong" (up to about 2 minutes). The recording is transcribed to text.
- The voicemail prompt asks every caller to say their postcode, because landline callers can't receive SMS. Postcode is extracted from the transcript. If it can't be found, the enquiry is flagged "postcode missing" and the SMS asks the caller to reply with their postcode. A reply SMS is matched to the open enquiry.
- If the caller hangs up before leaving a message, a missed-call enquiry is still created and an SMS is sent: "Sorry we missed you – reply with your name, postcode and what you need, or Gary will call you back after 3pm." This only goes to mobile numbers.

### 2. Website (per engineer)
- A one-page, fast, mobile-first site built from a reusable template, filled from the engineer's settings.
- It contains:
  - Name and logo.
  - Gas Safe number.
  - Services: breakdowns, servicing, landlord certificates, **boiler installs**, plumbing.
  - Areas covered.
  - "Working hours / call-back promise".
  - Reviews (added by hand in Phase 1).
  - Click-to-call to the business number.
  - No WhatsApp link in Phase 1. Bringing WhatsApp into the inbox needs the WhatsApp Business API and Meta business verification, so it is deferred. A loose link would send enquiries outside the inbox.
  - Enquiry form (name, phone, postcode, job type, message, optional photos).
  - Privacy notice.
- Selecting "boiler install" in the form reveals the install questions inline (see section 3).
- Hosting: on our app. Gary's own domain (e.g. garygas.co.uk) points to it. Basic local SEO is included: title, description, LocalBusiness/Plumber structured data, and a link to the Google Business Profile.
- Google Business Profile: set up by hand by Matt with Gary. It is not software in Phase 1. The site and GBP use the same business number.

### 3. Install details flow
- When the job type is "new boiler / quote" (from the phone menu or the form) and the customer's number is a mobile, the customer receives an SMS link. Landline callers get Gary's callback instead. The SMS link goes to a mobile page unique to that enquiry.
- The page asks for:
  - Property type.
  - Bedrooms and bathrooms.
  - Current boiler type (combi, system or regular; "not sure" allowed).
  - Boiler location.
  - Up to 6 photos: the boiler, the flue outside, the gas meter, and the label on the boiler.
  - Preferred timescale.
- Answers and photos attach to the enquiry. Gary's list shows a 📷 count.

### 4. Gary's inbox (mobile web app)
- Login is by magic link or a code sent by SMS/email. It is a single user per engineer in Phase 1.
- It installs to the home screen as a web app.
- **The list** shows open enquiries, grouped "New since you last looked" first. Within the list, items are ordered by urgency (no heat > install > service/certificate > other), then by travel time.
- **Each row shows:**
  - Urgency colour.
  - Job type.
  - Postcode area and district (e.g. SE9 Eltham).
  - Estimated van time from base.
  - Name.
  - Time received.
  - Indicators (voicemail, transcript, photos, postcode missing).
- **Detail view:** play the recording, read the transcript, see install answers and photos, and the caller's number.
- **Actions:**
  - **Call**: a **bridged callback through the business number**. The system rings Gary's mobile; when he answers, it connects him to the customer, who sees the business number, not Gary's personal one. The callback time is logged for measurement. (My call; Matt to confirm.)
  - **Done**: closes the enquiry, with an optional outcome: won / lost / not suitable.
  - **Decline politely**: sends a fixed, editable SMS, e.g. "Sorry, Gary isn't able to cover your area this time."
  - **Snooze to tomorrow.**
- **Alerts to Gary:**
  - An SMS to his mobile at a configured time (default **3:00pm on weekdays**) summarising new enquiries, with a link to the list.
  - An optional instant SMS or push for urgency 1 (no heat), so he can decide whether to text back during a break.
  - My call: SMS digests, because push on iPhone needs the web app installed and is less reliable.

### 5. Travel time
- Each engineer has a **base postcode** (Gary: his Lee address or SE12).
- For each enquiry, estimate driving time from base at about 3:30pm on the next working weekday, using a maps routing service that supports traffic-aware estimates. My call: Google Maps Routes API.
- Results are cached by postcode district to keep costs low.
- **Bands**, configurable per engineer: green < 20 minutes, amber 20–40 minutes, red > 40 minutes.
- Outside a configurable maximum (default 60 minutes), the enquiry is still shown but marked "outside area". Nothing is auto-declined.

### 6. Customer SMS messages
- Templates are editable per engineer, with sensible defaults.
- The acknowledgement time is calculated from now: "after 3pm today" before 3pm on a weekday, otherwise "tomorrow after 3pm" or "Monday". Answering hours and days are configurable.
- Opt-out wording follows UK SMS norms. Replies to the number are attached to the enquiry.

### 7. Multi-tenancy and data
- Core records: **engineer (tenant)** → settings (business name, Gas Safe number, base postcode, hours, templates, branding, phone number, domain) → **enquiries** (source: call, missed call, web form or SMS; job type; urgency; customer name and phone; postcode; transcript; recording; install answers; photos; travel time; status; outcome; timestamps) → **messages** (SMS sent and received).
- Each engineer can see only their own data. This is enforced at the database level.
- Outcome tracking (won / lost / not suitable, plus source) is captured from day one, to measure whether the product works and to give Gary a case study.

### 8. Measurement (pilot)
Weekly, visible to Matt:
- Enquiries by source and job type.
- Calls answered live vs captured.
- Time to callback.
- Enquiries won.
- Install enquiries.
- Declines due to distance.

### 9. Stubbed providers and demo mode
Matt can't set up Twilio quickly, so all external services sit behind small interfaces, each with a **real** and a **fake** implementation. A setting chooses which is used. The whole system must be fully usable in **demo mode** with no Twilio, maps or transcription accounts:
- **Telephony/SMS (fake):** a **phone simulator page** (visible to Matt only) lets him:
  - pretend to be a caller: enter a number, choose a menu option, type the "voicemail" (or upload an audio file), or hang up early;
  - send an inbound SMS reply;
  - accept or ignore a ring-through.

  It also shows an **outbox** of every SMS and call the system *would* have sent. The simulator drives the same code paths the real Twilio webhooks would use (it posts the same shaped events), so switching to real Twilio later is configuration, not a rewrite.
- **Transcription (fake):** returns the text typed into the simulator.
- **Travel time (fake):** a built-in table of approximate weekday-afternoon van times from SE12 to London postcode districts (rough values are fine). It is used until a maps key is added.
- **Postcode lookup:** postcodes.io is free and needs no account, so it can be used for real, with an offline fallback for tests.
- The database runs locally in demo mode (local Postgres/Supabase), so no hosted accounts are needed to try it.
- Demo mode also includes a seed engineer ("Gary Gas", base SE12) and some sample enquiries, so the inbox can be shown to Gary on his phone before anything is live.

### 10. Suggested tech (my calls, open to the builder)
- **App and website:** Next.js with TypeScript, hosted on Vercel.
- **Database, login and file storage:** Supabase (Postgres, with row-level security for tenants, and storage for recordings and photos), EU region.
- **Calls and SMS:** Twilio Programmable Voice and SMS.
- **Transcription:** a speech-to-text API that handles UK accents well. The builder chooses and compares a sample.
- **Postcode extraction:** a regex for UK postcodes, with a fallback to a small LLM call; postcodes are validated with postcodes.io.
- **Travel time:** Google Maps Routes API.

## Left to the builder
- Exact screen design and styling, following the website-design skills. Gary's branding comes from Gary.
- Choice of transcription provider, and how postcode extraction handles poor recordings.
- Error handling and retries for webhooks, and how failures alert Matt.
- Test approach.
- Admin tooling for Matt to set up an engineer (a seed script or simple admin page is fine).

## Open items (don't block the build)
- Matt to confirm the bridged callback (my call, above). Fallback: a plain dialler link. In demo mode the bridge is simulated.
- To confirm with Gary:
  - Whether he wants ring-through to his mobile, and for how many seconds.
  - Exact base postcode, and maximum travel time.
  - Whether he has an existing business number to port or forward.
  - Domain name, logo and photos, Gas Safe number, insurance details, and reviews from contacts.
  - Whether he takes weekend work.
