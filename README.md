# Plumbers Mate – Phase 1: "Never miss a job"

Enquiry capture for one-man-band gas engineers. Gary Gas (Lee, SE12) is the pilot.

- **Phone line.** During his after-3pm window, calls ring Gary first (he presses a key to take them). Otherwise callers get a keypad menu that includes the gas emergency line, then leave a voicemail. Missed calls are captured too.
- **Instant texts.** Customers get an SMS straight away: "Gary will call you back after 3pm today". The text also asks for their postcode if it's missing, and sends a photo link for boiler quotes.
- **Inbox for Gary.** A mobile web app listing enquiries by urgency and van time from his base. It has a Call back button (rings Gary, then connects him from the business number), plus Done, Decline politely and Snooze.
- **Website template.** One page per engineer, with an enquiry form. Choosing "New boiler" adds boiler questions and photo uploads.
- **3pm summary text**, 12-month deletion of recordings and photos, and pilot metrics.

Design: [`docs/superpowers/specs/2026-11-28-phase1-enquiry-capture-design.md`](docs/superpowers/specs/2026-11-28-phase1-enquiry-capture-design.md) · Build plan: [`docs/superpowers/plans/2026-11-28-phase1-enquiry-capture.md`](docs/superpowers/plans/2026-11-28-phase1-enquiry-capture.md) · Look and feel: [`DESIGN.md`](DESIGN.md)

## Run the demo

Requires Node 20+.

```bash
npm install
cp .env.example .env.local     # optional – the defaults work for the demo
npm run demo:reset             # fresh local database with Gary Gas + 6 sample enquiries
npm run dev
```

| URL | What it is |
|---|---|
| http://localhost:3000/site/gary-gas | Gary's public website |
| http://localhost:3000/admin/sim | **Phone simulator.** Play the customer and see every text/call in the outbox. Basic auth with any username and password `admin` (`ADMIN_PASSWORD`). |
| http://localhost:3000/login | Gary's inbox. Log in with **07700 900200**; the code appears in the simulator's outbox. |
| http://localhost:3000/admin/metrics | Pilot metrics for the last 7 days |

**Show Gary on his phone:** put your computer and his phone on the same Wi-Fi and run `npm run dev -- -H 0.0.0.0`. Then open `http://<your-computer's-IP>:3000/login` on the phone.

### Try this in the simulator
1. Leave the time on **Wed 10:00 – Gary on council job**, then press **Call**, then **3**. Say "Tom Reed SE3 7AA new combi please".
2. The outbox shows the acknowledgement and the boiler photo link. Open the link and fill it in.
3. Switch to **Wed 16:00**, call again, then press **Gary accepts** to see the ring-through screening.
4. Text **SE3 7AA** from a number whose enquiry is missing a postcode, or text **STOP**.
5. Log in as Gary and press **Call back**. The outbox shows the bridged call. Press **Answer as Gary**.

## What's fake (demo mode, `PROVIDERS=fake`)

| Real thing (later) | Demo stand-in |
|---|---|
| Twilio calls and SMS | The simulator posts the same webhooks Twilio would. Outgoing texts and calls go to the outbox (`sim_outbox` table). |
| Speech-to-text | The words typed into the simulator |
| Google Maps travel times | Rough van minutes from SE12 in `data/travel-se12.json` |
| postcodes.io | A built-in outcode → area name list |
| Supabase Postgres and storage | Embedded PGlite and files under `.data/` |

Swapping in the real services is the "go live" plan. Each one sits behind an interface in `src/providers/types.ts`. **Before real numbers go live, add Twilio webhook signature checks.**

## Develop

```bash
npm test          # unit and integration tests (Vitest, in-memory database)
npm run e2e       # end-to-end smoke test (Playwright, its own server on :3100)
npm run typecheck
```

- `src/domain/`: pure rules (jobs, phone numbers, postcodes, London time, travel bands)
- `src/server/`: services (enquiries, voice, sms, inbox, install, webform, digest, metrics, auth)
- `src/providers/`: interfaces plus fake implementations
- `src/db/`: schema, SQL migrations (with row-level security per engineer), seed
- `src/app/`: pages and webhook routes

Each engineer's data is isolated by Postgres row-level security. Tenant queries run as the `app_tenant` role through `withTenant()`.
