# Plumbers Mate – context

_Last updated 29 Nov 2026. Read this first in any new chat or agent session. This repo is public: business-private details (ownership, pricing, Gary's own business set-up) live in Matt's Claude project, not here._

## What it is
**Plumbers Mate is a work planner for one-man-band gas engineers.** It makes sure they **never miss a big job**: it catches missed calls and texts, reads voicemails, spots what matters (gas smells, vulnerable customers, boiler replacements), and gets the job booked. From 30 Nov 2026 it also does the paperwork Gary actually uses GasApp UK for – **gas certificates and invoices** – so he can drop GasApp. Positioning: *wins you the work, and does the paperwork.*

## People
- **Matt** – builds and runs Plumbers Mate with Claude; reviews and merges everything.
- **Gary** (Gary Gas, Lee SE12, south-east London) – pilot customer and co-founder. Gas Safe registered engineer; busy on other work until ~3pm on weekdays and wants more private work. Uses **GasApp UK** only for gas certificates and invoices – the two things we're now building.

## Market
- ~80k Gas Safe businesses in the UK, mostly 1–2 people. The pain that sells: **missing big jobs** (boiler replacements – the first callback usually wins).
- Competitors: TradeMore (Checkatrade), TradeHalo, TextBack Pro, CallMate, AI receptionists; job/paperwork apps (Tradify, Powered Now, ServiceM8, Fergus, Gas Engineer Software, GasApp UK) – we sit alongside these, not against them.
- Expansion later: heat pumps → electricians → roofers/kitchens via "trade packs". Gas first.

## Product decisions
- **Top priority (30 Nov 2026): gas certificates and invoices** (backlog P1, P2, R1, R3, I1, R2, R4, I2). Reverses the earlier "no paperwork" decision. Certificates must meet the HSE minimum for gas safety records; nothing is pre-ticked "safe"; sent documents can't be edited, only corrected as a new version. Still not building: quotes, card payments (later), stock.
- Inbox order: gas smell → vulnerable / no heat → big job → the rest.
- Every new feature behind a **feature flag**: on in the demo, off for real engineers until Matt switches it on at `/admin/features`.
- Gary wants **simplicity**: one Answerphone switch, ready-made hours, 3-option phone menu, one combined customer text, Done / Later / Not for me.

## What's built (demo, live on Render)
- Gary's website (`/site/gary-gas`), enquiry form with boiler details/photos.
- Calls: ring-through in his free hours, otherwise answerphone menu (1 no heat, 2 service/certificate, 3 new boiler/anything else) → voicemail → instant text to the customer.
- Voicemail reader (rules, optional Claude Haiku): name, address, postcode, summary, boiler make, flags (gas smell, no heat, leak, vulnerable, big job). Eval: 30 labelled examples + 10 unseen holdout.
- Texts to Gary: GAS SMELL and BIG JOB straight away; everything else in the 3pm summary.
- Inbox, enquiry, one-tap call back via business number, **Book it** (day + morning/afternoon/evening or exact time, confirmation text), **Google review request** next morning after Done, Hours/Away settings, **Questions & ideas** page for Gary (`/inbox/feedback`), admin: phone simulator, feature switches, feedback, metrics.
- Demo data: one engineer (Gary Gas), 30 example enquiries; demo resets on deploy only if sample data changed. Gary's feedback survives resets.
- Checks (all green on main): 301 tests, 2 e2e, 48 demo journeys, reader thresholds (examples ≥95%, holdout ≥85%).

## Architecture
- Next.js 15 + React 19 + TypeScript + Tailwind v4 + Drizzle; **PGlite** (embedded Postgres) on the Render disk `/var/data` with per-engineer row-level security; files on disk; feedback in `feedback/feedback.jsonl`.
- Pluggable providers (fake in demo → real at go-live): calls, texts, speech-to-text, reader, travel, postcodes, files.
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

Outside GitHub, scheduled Claude tasks run a nightly QA, a weekly market-research report and a Monday digest for Matt.

Safety rails: agents never merge, deploy, touch secrets or contact anyone; flags off for real engineers; nothing goes live without green checks and Matt's merge.

## Backlog snapshot
- **Ready (top first):** P1 business details + documents · P2 customers/properties · R1 landlord gas safety record · R3 warning notice · I1 invoices · R2 homeowner/service record · R4 certificate due reminders · I2 chase unpaid · then E1, B3, F1, H2.
- **After C1 (merged):** C7 several properties one visit · C2 this week's jobs → C3 reminder day before · C4 "On my way" · C5 phone calendar feed · C6 today in order.
- **Needs a decision:** ballpark price by text (if Gary quotes outside GasApp) · CIS on invoices · card payments · accountant export · other certificate types · trade packs · real phone go-live route · scrap log · stock.
- **Later / low priority:** S1–S9 go-live hardening (managed Postgres, object storage, backups, rate limits + spend caps, security headers, error tracking, real cron timers, Dependabot, data-protection pack) · K1–K7 admin (admin accounts with 2FA, sign-up, approval queue, engineers list, engineer page with export/delete + audit log, onboarding checklist, billing status).
- **Not building:** formal quotes (for now).

## Open items
- Waiting on **Gary's answers** on the Ideas page (big job definition, interrupt texts, booking slots, job lengths, calendar, start point, review timing, GasApp reminders/quotes, Copy to GasApp, payment chasing, landlord visits, prices, WhatsApp, phone network/divert, most useful, fair price). When in, Matt wants to **refactor the backlog with Claude and build on it**.
- Go-live (later): Twilio number + call divert (or WhatsApp), H1, S-series hardening, daily cron jobs, Gary's real Gas Safe number/reviews/photos/domain, Google Business Profile, ICO registration, data-processing agreement.

## Working rules
- Plain English, short, decisions first.
- Never put personal data (customers, bank details, anyone's contact details) in this public repo.
- Keep this file current when something big changes (decisions, what's built, agents).
