# Plumbers Mate – context

_Last updated 24 Dec 2026. Read this first in any new chat or agent session. This repo is public: business-private details (ownership, pricing, Gary's own business set-up) live in Matt's Claude project, not here._

## What it is
**Plumbers Mate gets one-man-band gas engineers through a housing contractor's list without losing their own customers.** He pastes the day's list and gets a route (AMs by 1pm, PMs to knock on the way past), taps Done / No access, and ends with a tally to copy into the contractor's portal. Meanwhile his own callers get a text back and land in the inbox sorted (gas smell, big job, no heat, vulnerable), so he knows who to ring. Private gas safety records and invoices are in the same app. We never invoice contract work or connect to a contractor's system.
Positioning (24 Dec 2026): *"Get through your contract list without losing your own customers."* **Current goal (MVP): the pilot engineer live on real phones** – see the "MVP" section at the top of `docs/backlog.md`.

## People
- **Matt** – builds and runs Plumbers Mate with Claude; reviews and merges everything.
- **Gary** (Gary Gas, Lee SE12, south-east London) – pilot customer and co-founder. Gas Safe registered engineer; busy on other work until ~3pm on weekdays and wants more private work. Uses **GasApp UK** only for gas certificates and invoices – the two things we're now building.

## Market
- ~80k Gas Safe businesses in the UK, mostly 1–2 people. The dread that sells: **missing a boiler install** – mostly calls they don't answer (callers hang up without a voicemail and ring the next engineer).
- Competitors: missed-call text-back (TextBack Pro, Checkatrade TradeMore, CallMate, AI receptionists); paperwork apps (GasApp UK, Gas Engineer Software, Tradify, Powered Now, ServiceM8). Our edge: gas-specific reading, boiler photos, and the paperwork in one app.
- Expansion later: heat pumps → electricians → roofers/kitchens via "trade packs". Gas first.

## Product decisions
- **MVP (1 Dec 2026):** T0 live copy for real engineers + T1 real phones (Twilio, divert mode, text-back on every hang-up, daily text cap) → G2, G3, G4, C8 → A2 address finder → D1 → R5 + I3 professional PDFs → H2 own voice + T3 weekly "calls you'd have missed" → S3/S4/S6/S7/S9 hardening. Parked until a 2-week pilot: M1, I4, X1, WhatsApp, admin, C3–C7, other certificate types.
- Inbox order: **gas smell → big job → vulnerable / no heat → rest** (the engineer's choice); vulnerable / no heat still send an instant alert. Big job = new boiler installation.
- Certificates meet the HSE minimum content for gas safety records; nothing is pre-ticked "safe"; sent documents can't be edited, only corrected as a new version; kept 3 years. Not building: formal quotes.
- No automated Google review texts for the pilot engineer (feature stays for others).
- Every new feature behind a **feature flag**: on in the demo, off for real engineers until Matt switches it on at `/admin/features`.
- **Simplicity**: big buttons, plain words, fewest taps.

## What's built (demo, live on Render)
- **Win the work:** website + enquiry form, answerphone menu + voicemail, instant text back (incl. hang-ups), voicemail reader with flags (gas smell, no heat, leak, vulnerable, big job), alerts, 3pm summary, priority inbox, one-tap call back via the business number, Book it (up to 6 months ahead), Jobs tab, "seen before", "how did you hear", Questions & ideas page.
- **Do the paperwork:** business details, customers & properties, landlord / homeowner / service gas safety records (signed, PDF, private link), warning notices, invoices (numbering carries on, mark paid, Money page), certificate due reminders, invoice chasers.
- Redesigned engineer app ("built for the van": coloured pipe tag per job, bottom tab bar, fixed action dock).
- Demo data: one engineer (Gary Gas), 30 example enquiries; demo resets on deploy only if sample data changed. Feedback survives resets.
- Checks (all green on main): ~450 tests, e2e, ~85 demo journeys, reader thresholds (examples ≥95%, holdout ≥85%).

## Architecture
- Next.js 15 + React 19 + TypeScript + Tailwind v4 + Drizzle; **PGlite** (embedded Postgres) on the Render disk `/var/data` with per-engineer row-level security; files on disk; feedback in `feedback/feedback.jsonl`.
- Pluggable providers (fake in demo → real at go-live): texts, calls, recordings, transcription, reader, travel, postcodes, address finder, email, files.
- Two Render services from the same code: the **demo** (now) and a **live** copy for real engineers (T0, coming).
- Hosting: **Render** (starter, Frankfurt), deploys automatically from GitHub **main** on every merge. URL: https://plumbers-mate.onrender.com
- Design: `DESIGN.md` – trusted local tradesman (navy #14213d, cream #fbf8f3, orange #c2410c, amber #f2b544; Bricolage Grotesque + Public Sans; Lucide icons).
- Diagrams of the flow, architecture and agents are kept in Matt's Claude project.

## Repo and workflow
- GitHub: **mattberr1978/plumbers-mate** – **public** (private broke the Claude GitHub connector, cloud agents and free Actions minutes; make private before selling). main is protected (PR + green CI). Default branch main.
- `CLAUDE.md` – house rules for agents. `docs/backlog.md` – the backlog (IDs, flags, Needs, Touches, "Assumed" defaults). `docs/feedback-log.md` – Gary's feedback already folded in. `data/gary-questions.json` – questions on Gary's Ideas page.
- Changes reach main only through pull requests. Matt can create/merge PRs and start agents from his phone; small changes can go via a GitHub issue starting `@claude …`.

## Agents
In **GitHub Actions** (`.github/workflows/claude-*.yml`, Claude Code action, secret `CLAUDE_CODE_OAUTH_TOKEN` – must be pasted on one line):
- **Builder** – Sun/Tue/Thu 22:37 UTC or Run workflow with a job ID; up to 3 in parallel on different jobs; tests first, behind a flag; fixes conflicts/review comments first; never merges.
- **Reviewer** – Mon/Wed/Fri 05:31 UTC; comments "Ready for Matt" / "Needs changes".
- **Planner** – Sat 10:27 UTC; fetches Gary's feedback (`/api/feedback/export`, secrets `FEEDBACK_EXPORT_TOKEN` in Render + GitHub, `PLUMBERS_MATE_URL` in GitHub), updates the backlog, writes specs.
- **@claude** – Matt (repo owner only) comments `@claude …` on a PR/issue.
- Agent PRs start CI with `gh workflow run ci.yml`; new demo journeys go in `scripts/uat-journeys/`; agents can't edit `.github/workflows`.

- **Overnight builds** (`.github/workflows/overnight.yml`, 01:37 UTC) start one builder per job in `docs/overnight-jobs.txt`, skipping jobs that already have a PR.

Outside GitHub, scheduled Claude tasks run a nightly QA, a weekly market-research report, a Monday digest and (when overnight builds run) a morning digest for Matt.

Safety rails: agents never merge, deploy, touch secrets or contact anyone; flags off for real engineers; nothing goes live without green checks and Matt's merge.

## Backlog snapshot
See `docs/backlog.md` – the **MVP** section at the top is the order. Overnight builds take the job IDs in `docs/overnight-jobs.txt`.

## Open items
- Still to hear from the pilot engineer: happy to divert?, which GasApp forms, CIS on contractor invoices, next invoice number/prefix, how records are sent and tenant copies.
- Go-live (Matt): Twilio account + spend cap + UK number, live Render service, divert set-up, ICO registration and privacy notice, first live test call.

## Working rules
- Plain English, short, decisions first.
- Never put personal data (customers, bank details, anyone's contact details) in this public repo.
- Keep this file current when something big changes (decisions, what's built, agents).
