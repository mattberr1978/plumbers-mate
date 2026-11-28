# Plumbers Mate – Phase 1: "Never miss a job"

Enquiry capture for one-man-band gas engineers. Gary Gas (Lee, SE12) is the pilot.

- **Phone line.** During his after-3pm window, calls ring Gary first (he presses a key to take them). Otherwise callers get a keypad menu that includes the gas emergency line, then leave a voicemail. Missed calls are captured too.
- **Instant texts.** Customers get an SMS straight away: "Gary will call you back after 3pm today". The text also asks for their postcode if it's missing, and sends a photo link for boiler quotes.
- **Inbox for Gary.** A mobile web app listing enquiries by urgency and van time from his base. It has a Call back button (rings Gary, then connects him from the business number), plus Done, Decline politely and Snooze.
- **Website template.** One page per engineer, with an enquiry form. Choosing "New boiler" adds boiler questions and photo uploads.
- **3pm summary text**, 12-month deletion of recordings and photos, and pilot metrics.

Design: [`docs/superpowers/specs/2026-11-28-phase1-enquiry-capture-design.md`](docs/superpowers/specs/2026-11-28-phase1-enquiry-capture-design.md) · Build plan: [`docs/superpowers/plans/2026-11-28-phase1-enquiry-capture.md`](docs/superpowers/plans/2026-11-28-phase1-enquiry-capture.md) · Look and feel: [`DESIGN.md`](DESIGN.md)

## Install Node.js (one-off)

You need **Node.js 20 or newer**. Check with `node -v` in a terminal. If it says "command not found" or shows a version below 20, install it:

| Computer | How |
|---|---|
| **Mac** | `brew install node`, or download the **LTS** installer from https://nodejs.org |
| **Windows** | Download the **LTS** installer (.msi) from https://nodejs.org and run it with the default options. Alternatively, in PowerShell: `winget install OpenJS.NodeJS.LTS` |
| **Linux (Ubuntu/Debian)** | `curl -fsSL https://deb.nodesource.com/setup_22.x \| sudo -E bash - && sudo apt-get install -y nodejs` |

Afterwards, **close the terminal and open a new one**, then check `node -v` again.

You also need **git** to get the code: on Mac it's already there (or `brew install git`); on Windows use https://git-scm.com; on Linux run `sudo apt-get install -y git`. Then:

```bash
git clone https://github.com/mattberr1978/plumbers-mate.git
cd plumbers-mate
```

On Windows, use **PowerShell** or **Windows Terminal**. All the `npm` commands below are the same on every computer.

## Run the demo

```bash
npm install
npm run demo:reset             # fresh local database with Gary Gas + 6 sample enquiries
npm run dev
```

| URL | What it is |
|---|---|
| http://localhost:3000/site/gary-gas | Gary's public website. In demo mode its **Call** buttons open the phone simulator with Gary selected. |
| http://localhost:3000/admin/sim | **Phone simulator.** Play the customer and see every text/call in the outbox. Basic auth with any username and password `admin` (`ADMIN_PASSWORD`). |
| http://localhost:3000/login | Gary's inbox. In demo mode, tap **Open Gary Gas's inbox**: there's no texted code. The live version texts a code to the engineer's mobile. |
| http://localhost:3000/admin/metrics | Pilot metrics for the last 7 days |

**Show Gary on his phone:** put your computer and his phone on the same Wi-Fi, and start the app with `npm run dev -- -H 0.0.0.0`. Find your computer's address:

- **Mac:** `ipconfig getifaddr en0`
- **Windows:** `ipconfig`, then look for the "IPv4 Address" line
- **Linux:** `hostname -I`

On the phone, open `http://<that address>:3000/login`. The links inside simulated texts still say `localhost`, so on the phone type the address yourself. On Windows, allow Node through the firewall if it asks.

Stop the app with **Ctrl+C**. Stop it before running `npm run demo:reset`.

### Try this in the simulator
**Working hours:** in Gary's inbox, the bar at the top shows whether calls ring him or go to the answerphone, with **I'm free now** and **I'm busy** buttons for today. **Hours** sets his weekly times, ring length, summary time and **Away** dates. Customer texts and the voicemail follow these automatically. The simulator shows his current status under the engineer picker. Overrides use the real clock, so set the simulator's time to **Real time** to try them.

**Voice mode:** tick **🎙 Voice mode** to hear the call through your speakers and leave the voicemail with your microphone. Use Chrome, Edge or Safari, and allow the mic when asked. Number keys 1–5 work as the keypad. What you say is transcribed by the browser and appears as you speak, and you can correct it before pressing **Finish message**. Gary's inbox then plays the real recording. Online this needs https, which Render provides.

1. Leave the time on **Wed 10:00 – Gary on council job**, then press **Call**, then **3**. Say "Tom Reed SE3 7AA new combi please".
2. The outbox shows the acknowledgement and the boiler photo link. Open the link and fill it in.
3. Switch to **Wed 16:00**, call again, then press **Gary accepts** to see the ring-through screening.
4. Text **SE3 7AA** from a number whose enquiry is missing a postcode, or text **STOP**.
5. Log in as Gary and press **Call back**. The outbox shows the bridged call. Press **Answer as Gary**.

## Put the demo online (Render)

This lets people try the demo from anywhere, e.g. Gary on his phone in London. `render.yaml` sets everything up: one always-on web service plus a 1GB disk, so the demo data survives restarts.

1. Sign up at https://render.com (log in with GitHub) and add a payment card. The Starter plan and disk are paid; check current prices.
2. **New → Blueprint**, pick the `plumbers-mate` repo and branch, then **Apply**.
3. When asked, set **ADMIN_PASSWORD** to a password for the phone simulator. Leave **APP_URL** blank for now.
4. Once it's live, copy its address (e.g. `https://plumbers-mate.onrender.com`). Under **Environment**, set **APP_URL** to that address and save. Render restarts the app.
5. Open `<address>/admin/sim` and `<address>/login`. The links in simulated texts now work on any phone.

Every push to the branch redeploys automatically. Demo data is kept across deploys. Creating a fresh database needs more memory than the 512MB server has, so it's built during the build (`npm run build:demo-data`) and copied to the disk on first boot. To start the demo over, open the service's **Shell**, run `rm -rf /var/data/*`, then restart the service.

### Demo acceptance run
`node scripts/uat.cjs` plays all 38 journeys (texting, calls, voice mode, photo link, website, inbox, digest) against a running app and prints PASS/FAIL for each. Point it at Render with `UAT_URL=https://plumbers-mate.onrender.com ADMIN_PASSWORD=<yours> node scripts/uat.cjs`. It adds test enquiries, so reset the demo afterwards if you want a clean inbox.

### Voicemail reader
Every voicemail, text and website message is read to pull out the caller's **name, address, a one-line summary, boiler make** and **flags** (gas smell, no heat, leak, vulnerable). These show in Gary's inbox. Nothing is ever sent to customers. If someone mentions smelling gas, Gary gets a **GAS SMELL** text straight away.

- By default it uses built-in rules: free, and fine for clear messages.
- To use Claude instead, which is much better with messy real speech, add **`ANTHROPIC_API_KEY`** under the service's **Environment** in Render. Optionally set **`ANTHROPIC_MODEL`** (default `claude-haiku-4-5`). If Claude is unavailable, it falls back to the rules automatically.

Uptime: `GET /api/health` returns `{"ok":true}` without changing anything. Point a free monitor such as UptimeRobot at it.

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
