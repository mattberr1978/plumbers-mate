# Plumbers Mate – house rules for agents

Read `CONTEXT.md` first for what the product is, what's built, how it's deployed and how the agents work.

Plumbers Mate catches missed calls for one-man-band gas engineers and turns them into jobs ("never miss a big job").
Pilot customer: Gary Gas (Lee, SE12). Owners: Matt (product/tech) and Gary (trade), 50/50.
The people using it are busy tradespeople: plain words, big buttons, nothing clever.

## Agents
The builder, reviewer and planner run as GitHub workflows (`.github/workflows/claude-*.yml`, needs the `CLAUDE_CODE_OAUTH_TOKEN` repo secret). Matt can also type `@claude …` on any PR or issue.

## Working alongside other builders
- Stay inside the areas listed under your job's **Touches** in `docs/backlog.md`; other builders may be working elsewhere at the same time. If you truly need to change something outside them, keep it minimal and say so in the PR.
- If the same check still fails after two honest attempts at a fix, stop: open the PR as a draft and explain what fails and what you tried. Never weaken the check.
- Your model comes from `docs/agent-models.txt` (sonnet for quick scoped jobs, opus for bigger ones, fable for the hardest long-running ones).

## Never
- Never push to `main`, merge a pull request, or deploy. Every change goes through a PR that Matt approves.
- Never read, write, print or commit secret *values* (`.env`, `.env.local`, API keys, tokens, Render settings). Writing code that reads a secret by name through `src/config.ts` (e.g. `TWILIO_AUTH_TOKEN`), and listing that name with an empty value in `.env.example`, is fine – that's how secrets are meant to be used. If a job needs a secret value set, say so in the PR for Matt to add in Render.
- Never use real customer data. Demo data only (Ofcom drama-range numbers, fictional names).
- Never contact Gary, customers or anyone outside this repo, and never sign up for or pay for anything.
- Never weaken a test or the CI checks to make something pass.

## How to work
- **Every new feature goes behind a feature flag** (`src/domain/features.ts`): add it with `demo: true, live: false`, check it with `isFeatureOn(eng, 'key')` on the server, and test both on and off. With the flag off, the app must behave exactly as before. Matt switches features on at `/admin/features`. Bug fixes and refactors don't need a flag.
- One small change per PR (at most a day's work), tied to one GitHub issue (`Closes #N`).
- Test first: write a failing test, make it pass, then tidy up. Vitest for logic, Playwright for journeys.
- Before opening a PR, all of these must pass locally:
  - `npm run typecheck`
  - `npx eslint .`
  - `npm test`
  - `npm run e2e`
  - `npx tsx scripts/reader-eval.ts --min 95` and `npx tsx scripts/reader-eval.ts --file data/reader-holdout.json --min 85`
  - The 41-journey UAT against a production build (see `.github/workflows/ci.yml` for the exact commands).
- Don't tune the reader rules on `data/reader-holdout.json`; it's the honest check.
- PR description in plain English for Matt: what changed, why, how to check it on the preview, screenshots for anything visual, risks.
- The to-do list is `docs/backlog.md`. Jobs have IDs (e.g. `B1`); branch names start `agent/<ID>-`. Builders don't edit the backlog – open PRs show what's in progress.
- New demo journeys go in their own file in `scripts/uat-journeys/` (see the README there), never in the middle of `scripts/uat.cjs`.
- Never edit `.github/workflows/` (agents aren't allowed to); say in the PR if a workflow change is needed.
- Migrations: next number + descriptive name; never edit a merged migration.
- Gary's answers and ideas come from the app's "Questions & ideas" page (`data/gary-questions.json` holds the questions). The planner folds them into the backlog weekly; `docs/feedback-log.md` records what's been processed. If you build on an "Assumed" default, add a matching question there.
- If an issue is unclear or needs a product/money/security decision, don't guess: comment on the issue, add the `needs-decision` label and stop.

## Finding your way round the code (save tokens)
Most of a run's tokens go on reading. Find first, then read only what you'll change:
- Locate with `Grep`/`Glob` (`grep -rn "functionName" src`, `grep -rln "AppTabs" src/app`) rather than opening files to look.
- Use the Map below and `docs/` to pick the right folder before searching.
- `Read` only the files you'll edit or the exact function you depend on, with `offset`/`limit` for big files.
- Never dump whole folders, `git log -p`, full test output or long logs: use `tail -40`, `grep FAIL`, and test name filters (`npx vitest run tests/server/invoices.test.ts -t "overdue"`).
- If `mcp__graphify__*` tools are available (Matt's Cowork sessions), use them first for where-is / who-calls / what-breaks questions; they answer from a code graph of `main`.

## Map
- `src/domain` – pure rules (hours, jobs, postcodes, phone numbers). Times are Europe/London.
- `src/server` – enquiries, voice/SMS webhooks (Twilio-shaped), reading, settings, inbox.
- `src/providers` – pluggable providers; `fake` ones write to `sim_outbox` for the simulator.
- `src/app` – Next.js App Router: `/site/[slug]` website, `/inbox` Gary's inbox, `/admin/sim` phone simulator, `/admin/features` feature switches.
- `src/db` – Drizzle + PGlite, migrations, demo seed (`data/demo-enquiries.json`).
- Design tokens and rules: `DESIGN.md`. Specs and plans: `docs/superpowers/`.
- Security must-do before any real phone number: verify Twilio/WhatsApp webhook signatures.
