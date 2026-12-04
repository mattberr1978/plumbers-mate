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
5. Set up the cron jobs for the live copy the same way as the demo's (same paths, the live `CRON_SECRET`).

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

## If something goes wrong

- **"refusing to start the live copy on it"** in the log: the live service is pointing at a disk with demo data. Check the disk name is `live-data`.
- **"Set real values for …"**: a secret is missing or still the default – add it in the service's Environment settings.
- **`pg-unfinished-…` folder on the disk**: an earlier first boot failed half way. The start script moved it aside rather than deleting it; once the live copy works it can be removed from the Render shell.
