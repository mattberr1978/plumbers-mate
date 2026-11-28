# Voicemail reader: design

_28 Nov 2026 · Matt approved "voicemail reader next" ("Yes")._

## Why
Today Gary's inbox shows "No name" and a raw transcript. He has to read every message to find who it is, where they are and what's wrong. Pulling those out automatically saves time on every call-back.

## What it does
For each enquiry's text (voicemail transcript, SMS body, web form message), the reader extracts:
- `customerName`: e.g. "Mrs Patel". Only set if the enquiry has none.
- `address`: e.g. "14 Manor Road".
- `postcode`: used only if the enquiry has no full postcode.
- `summary`: one line, at most 90 characters, in plain words, e.g. "Combi not firing – no heating or hot water since this morning".
- `boilerMake`: e.g. "Worcester Bosch".
- `flags`: any of `gas_smell`, `no_heat`, `leak`, `vulnerable`.

## Readers
- **Rules** (default; demo). Uses phrase patterns for names ("it's/this is/my name is/{name} here", titles Mr/Mrs/Ms/Miss/Dr), UK street patterns, a list of boiler makes, and keyword flags. It is deterministic and free.
- **Claude** (when `ANTHROPIC_API_KEY` is set). Calls the Messages API with a fixed instruction and returns JSON checked with Zod. The model is set by `ANTHROPIC_MODEL` (default `claude-haiku-4-5`). On any error or timeout (8s) it falls back to Rules.

## Safety
- The reader only enriches data for Gary. It never generates text for customers.
- If `gas_smell` is flagged, Gary gets an immediate SMS: "GAS SMELL mentioned: {who}, {where}. They were told to ring 0800 111 999. {link}". This is sent once per enquiry, whatever the urgent-alert setting.
- The reader never changes job type or urgency. The caller's own keypad choice stands.

## Where it shows
- **Inbox row:** name, plus the summary in place of the bare job label's second line. Flags show as small badges: ⚠ Gas smell / No heat / Leak / Vulnerable.
- **Enquiry page:** a "What's wrong" summary, address, boiler, and flags above the transcript.

## Health check
`GET /api/health` → `{ ok: true }` when the database answers `SELECT 1`. It writes nothing and is safe for uptime monitors.
