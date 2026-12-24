# Runbook

Steps Matt follows by hand. Never paste real values (passwords, tokens, phone numbers) into this file or anywhere in the repo.

## Two copies of the app

| | Demo | Live |
|---|---|---|
| Render service | `plumbers-mate` | `plumbers-mate-live` |
| Blueprint file | `render.yaml` | `render-live.yaml` |
| Who uses it | anyone trying the product | real engineers (Gary first) |
| `PROVIDERS` | `fake` (phone simulator) | `twilio` (real phones) |
| Log in | tap an inbox | 6-digit code texted to the engineer's mobile |
| Data | sample Gary Gas data, reset when the sample data changes | **real customers – never reset** |
| Disk | `demo-data` | `live-data` (its own) |

Both deploy from GitHub `main` on every merge, from the same code.

## Set up real phones (once, before the live copy)

Do these in order. Twilio menu names move about; if one isn't where this says, use the search box in the Twilio console.

1. **Twilio account.** Sign up at twilio.com with a work email, turn on two-step log-in, then upgrade from trial (a trial account can only text and ring numbers you've verified). Top up a small amount, e.g. £20.
2. **Spend cap.** Twilio has no hard daily limit, so the cap is the balance:
   - Billing → **auto recharge: off**. When the balance runs out, texts and calls stop. Put a low-balance email reminder on.
   - Monitor → **Usage triggers**: email yourself when the daily total price passes an amount you'd want to know about.
   - Messaging → **Geo permissions**: United Kingdom only. Voice → **Geo permissions**: United Kingdom **low-risk** numbers only, everything else off.
   - On top of that the app has its own daily limits (see **Text limits** below).
3. **UK regulatory bundle.** Phone Numbers → Regulatory Compliance → Bundles → new, **United Kingdom, Mobile**. Ofcom rules mean you can't buy a number until Twilio approves it, so start this early.
   - Not a registered company: choose **Individual** – name and photo ID or passport, address, a real mobile number (not a Twilio one), email.
   - Registered company: company name and number, website, address, and a senior person's name, mobile and work email.
   - It asks if you're a direct customer or use Twilio in something you sell. The number is for Gary's business, so answer that truthfully; ask Twilio support if unsure whose details go in.
4. **Buy the number.** Phone Numbers → Buy a number → United Kingdom → **Mobile** (starts +447), with **both Voice and SMS**. Landline numbers can't text. This is the engineer's *business number*.
5. **Write down** (in your password manager, never in the repo): the Account SID (starts AC), the Auth Token, and the number written like `+447…` with no spaces.

Now set up the live copy (next section), then come back for the last two:

6. **Webhooks.** Phone Numbers → Active numbers → the number. All **HTTP POST**. Swap in the live address, and keep the part after `#` (it makes Twilio try again if the app is restarting; the app never sends twice because of it):

   | Setting | Address |
   |---|---|
   | A call comes in → Webhook | `https://<live address>/api/voice/incoming#rc=2&rp=ct,5xx` |
   | Call status changes | `https://<live address>/api/voice/status#rc=3&rp=ct,5xx` |
   | A message comes in → Webhook | `https://<live address>/api/sms/incoming#rc=3&rp=ct,5xx` |

   **Call status changes matters most**: without it, someone who just hangs up gets no text. The other webhooks (voicemail, transcript, call back) are set by the app itself. Leave the number out of any Messaging Service.
   Every webhook is checked against Twilio's signature. "Rejected webhook with a bad or missing Twilio signature" in the Render log means `TWILIO_AUTH_TOKEN` or `APP_URL` is wrong.
7. **First live test** – the checklist below. Do it with your own phones before Gary's.

## Set up the live copy (once)

You need the Twilio values from the section above first. The app won't start without them, and the log says which one is missing.

1. Render dashboard → **New → Blueprint** → pick this repo → set **Blueprint path** to `render-live.yaml`.
   This creates the paid `plumbers-mate-live` service (starter plan + 1 GB disk) – check the price Render shows before confirming.
2. Render asks for the values marked `sync: false`:
   - `ADMIN_PASSWORD` – a **new** long password, not the demo's one. Keep it in your password manager.
   - `APP_URL` – the service address Render gives it, e.g. `https://plumbers-mate-live.onrender.com`. It must be exact and start `https://`.
   - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` – from the Twilio console.
   - `TWILIO_NUMBER` – the number your own alerts come from, like `+447…` with no spaces. For the pilot, the same number as Gary's.
   - `OWNER_ALERT_NUMBER` – your own mobile, like `+447…`. You get one text when a daily limit is hit.
   `SESSION_SECRET` and `CRON_SECRET` are made up by Render automatically.
3. Wait for the first deploy. The log should say `First start: installing an empty live database`. Later deploys say `Using the existing live database` – the start script never replaces or resets it.
4. Check it: open the address. The front page shows only **Engineer login** – no Gary Gas demo site, no phone simulator. `/login` asks for a mobile number (no demo inbox buttons). `/api/health` says `{"ok":true}`.
5. The same Blueprint also creates the live copy's two timers, `plumbers-mate-live-timers` and `plumbers-mate-live-daily` (see **Timers** below). They pick up the live `APP_URL` and `CRON_SECRET` by themselves – nothing to type. Check the price Render shows for them too.
6. Add the engineer (next section) with the Twilio number as his **business number**, then do steps 6 and 7 above.

## First live test

Use two phones that aren't the engineer's, called A and B here. Each caller gets one automatic text a day, so don't test twice from the same phone and expect a second one.

- [ ] **Log in.** `/login` with the engineer's mobile: a code arrives within a few seconds and works.
- [ ] **Ring and hang up** (phone A). Ring the business number, hear the greeting, hang up. A gets a "Sorry we missed you" text and is in the inbox. Listen to **0800 111 999**: it must be read out clearly.
- [ ] **Leave a message** (phone B). Ring, press 1, say a name, postcode and problem, hang up. B gets a "Thanks" text. The message plays in the inbox straight away; the written version follows in a minute or two.
- [ ] **Text it** (phone A). Text a question to the business number. It joins A's enquiry. No second automatic text.
- [ ] **Say STOP** (phone A), then ring and hang up. No text. Then text START.
- [ ] **Call back.** In the inbox tap Call back on B. The engineer's phone rings from the business number, says "Press any key", and B then rings **showing the business number**.
- [ ] **Withheld and landline.** Ring with 141 in front, and from a landline. Both reach the inbox, neither gets a text.
- [ ] **Check Twilio.** Monitor → Logs → Errors is empty, and the cost looks right.

Then on **the engineer's own phone** (Gary is on O2):

- [ ] More → **My calls** → **Turn it on**, then dial the three codes. Each should answer with something like "Setting activation succeeded".
- [ ] From phone A, ring his **mobile** and let it ring out. You should hear the Plumbers Mate greeting, **not** O2 voicemail. Do it again while he's on a call, and with his phone switched off.
- [ ] The enquiry shows **A's number**, not his and not "withheld". If the network hides it, the message still comes in but no text can go back – tell Claude before going further.
- [ ] Turn it off with the three `##` codes, then ring 1750 for O2 voicemail, and check that works too.

**These codes must be tested on his actual phone.** `**61*` (no answer), `**67*` (busy) and `**62*` (off or no signal) are the UK standard: checked against [Vodafone's help page](https://www.vodafone.co.uk/business/help/mobile-services/manage-call-diverts) and [O2's community guide](https://community.o2.co.uk/t5/Pay-Monthly/Call-diversion/m-p/1429077); 1750 is from [O2's voicemail page](https://www.o2.co.uk/help/phones-and-devices/calls-and-messaging/voicemail). O2 may charge diverted calls, or block diverts on some tariffs. iPhones refuse to dial codes from a link ([Apple](https://developer.apple.com/library/safari/featuredarticles/iPhoneURLScheme_Reference/PhoneLinks/PhoneLinks.html)), so there the page copies the code to paste into the keypad.

## Text limits

| Texts | Most in a day |
|---|---|
| Everything ordinary, per engineer | 60 |
| To any one caller | 3 |
| Log-in codes, per engineer | 10 (and 3 every 15 minutes) |
| Gas-smell alerts to the engineer | 20 |

You get one text per engineer per day for each limit that's hit. They reset at midnight. The 3 to one caller includes texts the engineer sends himself (booking, on my way, an invoice). The numbers are at the top of `src/providers/twilio/guard.ts`.

## What isn't available on the live copy

- **Email.** The "Email it" button is hidden. Text it, or use **Share** to send from the engineer's own mail app.
- **Address finder.** It needs a paid Royal Mail licence. It stays off even if switched on in `/admin/features`; he types the address.
- **Road times**, unless `OPENROUTESERVICE_API_KEY` and `OPENROUTESERVICE_URL` are set. Without them driving times are estimates from the distance.
- **Good transcripts.** Twilio's are US English only, so expect wrong names and postcodes from a London accent. That's why callers are asked to text their postcode. The recording is always there. A better service can be swapped in behind `Transcriber`.
- **Knowing a text was delivered.** The app knows Twilio took it, not that it reached the phone. If Twilio doesn't answer, the app doesn't try again (so nobody gets it twice); the log says "A text wasn't confirmed by Twilio".
- **The phone simulator, demo log-in and sample data.**

**Privacy:** Twilio handles callers' numbers, texts, recordings and transcripts, including in the US. The privacy notice and ICO registration need to cover that before real customers ring. When the app deletes an old recording it deletes Twilio's copy too; texts and transcripts stay in Twilio until deleted there.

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
| `…-timers` | every 15 min, 07:00–21:45 UTC | `digest` – the engineer's afternoon summary (3pm by default, his own time in Settings); `booking-reminders` – "see you tomorrow" texts at 6pm the day before; `reviews` – Google review texts at 10am the day after a job (only if switched on); `alerts` – texts Matt if something needs a look (see **Backups and alerts**) |
| `…-daily` | 09:00 UTC (9am winter, 10am summer) | `invoice-reminders` – overdue invoice nudges; `cert-reminders` – "your gas check is due" texts; `retention` – deletes recordings and photos older than the engineer's retention period, and addresses on route day lists after 90 days; `backup` – the daily backup |

Customer texts only go out between 7am and about 11pm UK time, even if a run was missed.

**Cost:** each cron job is a small paid Render service (starter plan, billed by the minute it runs – about $1 a month each at this rate). Two for the demo, two for the live copy.

**Check they work:** Render dashboard → the cron job → **Logs**. Each run prints a line per job, e.g. `digest: Digest: 1 sent`. A failed run (shown red) says which job failed, e.g. `digest: FAILED (HTTP 401)` – 401 means the cron job's `CRON_SECRET` doesn't match the app's; anything else usually means the app was restarting (it tries once more after 30 seconds). **Trigger Run** on the cron job runs it straight away.

**Run one by hand** (from your laptop, values from your password manager – don't save them in a file):

```sh
APP_URL=https://<address> CRON_SECRET=<secret> node scripts/run-cron.mjs digest
```

**Add a new timer:** add the `job === '…'` line in `src/app/api/cron/[job]/route.ts`, then add the job name to the `startCommand` of one of the cron jobs in **both** Blueprint files (a test fails until you do).

## Backups and alerts

Once a day the live copy makes one locked (encrypted) file holding the whole database and all uploaded photos and recordings, and keeps up to 7 on its own disk. That covers mistakes. It doesn't cover losing the disk or the Render account, so **you pull a copy to your Mac every week**.

### Set up (once, before a real engineer's data goes in)

1. Make up a **backup passphrase** in your password manager: four or more random words, at least 16 characters. **Without it no backup can ever be opened**, and nobody can reset it. Keep a second copy somewhere that isn't your Mac.
2. Render → `plumbers-mate-live` → **Environment** → add:
   - `BACKUP_PASSPHRASE` – that passphrase.
   - `OWNER_ALERT_NUMBER` – your own mobile (the same setting the phones use), for alert texts.
3. Render → `plumbers-mate-live-daily` → **Trigger Run**. The log should end `backup: Backup: …MB saved`. `backup: FAILED (HTTP 500)` with `Backups are not set up` in the app's own log means the passphrase is missing or under 16 characters.
4. Pull your first copy and do the restore drill below. A backup you haven't opened isn't a backup yet.

If you ever change the passphrase, older backups still need the **old** one. Keep both until the old copies are gone.

### Every week: pull a copy

```sh
npm run backup:pull -- --url https://plumbers-mate-live.onrender.com
```

It asks for the live admin password, downloads the newest backup, checks nothing was lost on the way, and saves it in `PlumbersMateBackups` in your home folder (`--out <folder>` to change that). Put a weekly reminder in your calendar.

Keep the newest 5 and delete older ones: they hold customers' details, and the privacy page says backups go within six weeks. Don't put them in a shared folder.

### Restore drill (do it once now, then every three months)

Opens a backup on your Mac without touching the live copy.

```sh
npm run backup:restore -- --file ~/PlumbersMateBackups/<file>.pmbackup --into .data-restore
DATA_DIR=.data-restore PROVIDERS=fake npm run dev
```

It asks for the passphrase. The folder must be new or empty: a restore never writes over anything. Open `http://localhost:3000/login`, pick the engineer, and check yesterday's jobs and a photo are there. (`PROVIDERS=fake` means nothing you tap can text or ring a real customer.) Then stop the app and delete `.data-restore`.

If it says **Wrong passphrase**, try the previous one. If it says **damaged or incomplete**, use another copy.

### Restore the live copy for real

Do the drill with the same file first, so you know it opens. Anything entered since that backup will be missing afterwards. This part has been tested on a normal computer, not yet on Render itself.

1. Render → `plumbers-mate-live` → **Shell**. See the disk's own backups with `ls /var/data/backups`, then:

   ```sh
   cp /var/data/backups/<file>.pmbackup /var/data/restore-this.pmbackup
   ```

   To use one from your Mac instead, copy it up as `/var/data/restore-this.pmbackup` with `scp` (Render → **Connect → SSH** shows the address).
2. Check `BACKUP_PASSPHRASE` in **Environment** is the one that backup was made with.
3. Render → **Manual Deploy → Restart service**. The restore happens as the app starts, never while it's running. The log says `Putting the restored backup in place`. If it says `That backup could not be restored`, the app has started with the data it already had, and the line above says why.
4. Check the app. What was there before is kept in `/var/data/before-restore-…`. Delete that folder once you're happy, and within a week: it takes up room and holds customers' details.
5. **Trigger Run** on `plumbers-mate-live-daily`, so anything that should have been tidied away since the backup is removed again.

After a big upgrade of the database engine (PGlite), old backups may only open with the app version that made them. Pull a fresh copy straight after any such upgrade.

### Alert texts

One text at most a day, between 8am and 9pm, listing everything that needs a look. It comes from the first engineer's business number, so there are none until an engineer is added.

| The text says | What it means | What to do |
|---|---|---|
| `Last good backup was … ago` / `No backup has been made yet` | More than 36 hours without a good backup | `plumbers-mate-live-daily` → **Logs**. If it hasn't run, **Trigger Run**. If it says FAILED, look at the app's own log for the reason |
| `Backups are not set up` | `BACKUP_PASSPHRASE` is missing or too short | Set-up, step 2 |
| `Disk nearly full` | Under 200MB of the 1GB left. Backups stop before they could fill it | Delete old `before-restore-…` or `pg-unfinished-…` folders and any `restore-failed.pmbackup`; otherwise make the disk bigger in Render (it can't be made smaller again) |
| `The 15-minute timers stopped` / `never started` | No reminders, summaries or review texts are going out | `plumbers-mate-live-timers` → **Logs**, then **Trigger Run**. `HTTP 401` = the secrets don't match |
| `The daily timer stopped` / `never started` | No backups, invoice reminders or tidying up | Same, for `plumbers-mate-live-daily` |
| `The database is not answering` | The app is up but its database isn't | Restart the service. If it doesn't come back, restore |

**See everything at once:** `https://<live address>/api/health/detail` (admin password): database, disk, last backup, when each timer last ran, and a count of server errors by page. Error counts never include customers' details; the time of the last one helps you find it in Render's log.

### Know when the whole app is down

If the app is down it can't text you, so set up a free outside check by hand. Any uptime checker will do:

1. Make an account with one (e.g. UptimeRobot or Better Stack; check what the free plan covers).
2. Add an HTTPS check on `https://<live address>/api/health` every 5 minutes. It should expect status 200 and the text `"ok":true`.
3. Send its alerts to your email or phone.

Use `/api/health` only. It needs no password and gives nothing away. Don't point Render's or anyone's check at `/api/health/detail`.

### Addresses on route day lists

Those lists are other people's homes. **90 days** after a list's day, the daily `retention` job removes each stop's address, postcode, note and photos. The job number, job type, done / no access and reason, time and pay stay, so contract weeks and CIS totals don't change. Backups lose them as they are replaced.

- "3rd attempt in 90 days" on a stop means just that: older no-access visits are no longer known.
- A cleared list can't be started again; paste it in afresh.
- **Download results** should be done before then: afterwards the addresses are gone for good.
- To change it: `ROUTE_STOP_RETENTION_DAYS` in `src/domain/retention.ts`. The privacy page follows it.

## If something goes wrong

- **"refusing to start the live copy on it"** in the log: the live service is pointing at a disk with demo data. Check the disk name is `live-data`.
- **"Set real values for …"** or **"Plumbers Mate can't start"**: a setting is missing, still the default, or the wrong shape – add it in the service's Environment settings.
- **Nobody is getting texts**: check the Twilio balance first, then the log for "Daily text limit reached" or "Twilio said no" (look the error number up at twilio.com/docs/api/errors).
- **`pg-unfinished-…` folder on the disk**: an earlier first boot failed half way. The start script moved it aside rather than deleting it; once the live copy works it can be removed from the Render shell.
