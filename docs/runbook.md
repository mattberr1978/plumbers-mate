# Runbook

Steps Matt follows by hand. Never paste real values (passwords, tokens, phone numbers) into this file or anywhere in the repo.

## Two copies of the app

| | Demo | Live |
|---|---|---|
| Render service | `plumbers-mate` | `plumbers-mate-live` |
| Blueprint file | `render.yaml` | `render-live.yaml` |
| Who uses it | anyone trying the product | real engineers (Gary first) |
| `PROVIDERS` | `fake` (phone simulator) | `twilio` (real phones, T1) |
| Log in | tap an inbox | 6-digit code texted to the engineer's mobile |
| Data | sample Gary Gas data, reset when the sample data changes | **real customers – never reset** |
| Disk | `demo-data` | `live-data` (its own) |

Both deploy from GitHub `main` on every merge, from the same code.

## Set up the live copy (once)

Do this after **T1 · Real phones** is merged – until then the live copy has no way to send texts, so nobody can log in, and it won't start without Twilio settings.

1. Render dashboard → **New → Blueprint** → pick this repo → set **Blueprint path** to `render-live.yaml`.
   This creates the paid `plumbers-mate-live` service (starter plan + 1 GB disk) – check the price Render shows before confirming.
2. Render asks for the values marked `sync: false`:
   - `ADMIN_PASSWORD` – a **new** long password, not the demo's one. Keep it in your password manager.
   - `APP_URL` – the service address Render gives it, e.g. `https://plumbers-mate-live.onrender.com`.
   - `TWILIO_AUTH_TOKEN` (and the other Twilio values T1 adds) – from the Twilio console.
   `SESSION_SECRET` and `CRON_SECRET` are made up by Render automatically.
3. Wait for the first deploy. The log should say `First start: installing an empty live database`. Later deploys say `Using the existing live database` – the start script never replaces or resets it.
4. Check it: open the address. The front page shows only **Engineer login** – no Gary Gas demo site, no phone simulator. `/login` asks for a mobile number (no demo inbox buttons). `/api/health` says `{"ok":true}`.
5. The same Blueprint also creates the live copy's two timers, `plumbers-mate-live-timers` and `plumbers-mate-live-daily` (see **Timers** below). They pick up the live `APP_URL` and `CRON_SECRET` by themselves – nothing to type. Check the price Render shows for them too.

## Add a real engineer

From your laptop, in this repo:

```sh
npm run add-engineer -- --url https://plumbers-mate-live.onrender.com
```

It asks for: business name, the engineer's first name, **his own mobile** (log-in codes go there), the **business number** customers ring (the Twilio number), base postcode, Gas Safe number, and the hours he answers calls himself (e.g. `Mon-Fri 15:00-19:00, Sat 09:00-12:00`; blank = Mon–Fri 3–7pm). Then the live admin password (or set `ADMIN_PASSWORD` in your shell for that one command).

You can also give any answer as a flag, e.g. `--business-name "…" --first-name … --mobile … --business-number … --postcode … --gas-safe … --hours "…"`. Don't save the command with real details in a file in the repo.

It prints his log-in and website addresses. The details go straight to the live app over HTTPS (`POST /api/admin/engineers`, admin password needed); nothing is written to the repo, and the live database is only ever opened by the running app.

He starts with no sample data, no website areas or reviews, and every feature switch **off**.

## Switch on Gary's features

Open `https://<live address>/admin/features` (admin password) and, **for Gary only**, switch on:

- Book it (`bookIt`)
- Big job alert (`bigJobAlert`)
- Business details and documents (`paperwork`)
- Gas certificates (`certificates`)
- Invoices (`invoices`)
- Ask for boiler photos (`boilerPhotos`)

Leave **Ask for a Google review** (`reviewRequest`) **off** – Gary doesn't want automated review texts. Anything not listed stays off until you decide.

Don't use `FEATURES_ON` on the live service for these: it switches a feature on for every engineer, not just Gary.

## Timers (the 3pm summary, reminders, review texts, tidying up)

The app does not keep its own clock running. Render **cron jobs** tap it on a schedule by calling `/api/cron/<job>` with the `CRON_SECRET`; the app then works out what is actually due, so a late or repeated tap never sends a text twice. They are written in `render.yaml` (demo) and `render-live.yaml` (live), so Render creates them from the Blueprint.

| Cron job | When (Render uses UTC) | What it does |
|---|---|---|
| `…-timers` | every 15 min, 07:00–21:45 UTC | `digest` – the engineer's afternoon summary (3pm by default, his own time in Settings); `booking-reminders` – "see you tomorrow" texts at 6pm the day before; `reviews` – Google review texts at 10am the day after a job (only if switched on) |
| `…-daily` | 09:00 UTC (9am winter, 10am summer) | `invoice-reminders` – overdue invoice nudges; `cert-reminders` – "your gas check is due" texts; `retention` – deletes recordings and photos older than the engineer's retention period |

Customer texts only go out between 7am and about 11pm UK time, even if a run was missed.

**Cost:** each cron job is a small paid Render service (starter plan, billed by the minute it runs – about $1 a month each at this rate). Two for the demo, two for the live copy.

**Check they work:** Render dashboard → the cron job → **Logs**. Each run prints a line per job, e.g. `digest: Digest: 1 sent`. A failed run (shown red) says which job failed, e.g. `digest: FAILED (HTTP 401)` – 401 means the cron job's `CRON_SECRET` doesn't match the app's; anything else usually means the app was restarting (it tries once more after 30 seconds). **Trigger Run** on the cron job runs it straight away.

**Run one by hand** (from your laptop, values from your password manager – don't save them in a file):

```sh
APP_URL=https://<address> CRON_SECRET=<secret> node scripts/run-cron.mjs digest
```

**Add a new timer:** add the `job === '…'` line in `src/app/api/cron/[job]/route.ts`, then add the job name to the `startCommand` of one of the cron jobs in **both** Blueprint files (a test fails until you do).

## If something goes wrong

- **"refusing to start the live copy on it"** in the log: the live service is pointing at a disk with demo data. Check the disk name is `live-data`.
- **"Set real values for …"**: a secret is missing or still the default – add it in the service's Environment settings.
- **`pg-unfinished-…` folder on the disk**: an earlier first boot failed half way. The start script moved it aside rather than deleting it; once the live copy works it can be removed from the Render shell.
