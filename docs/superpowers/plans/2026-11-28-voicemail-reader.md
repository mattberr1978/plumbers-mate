# Voicemail Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Gary sees each enquiry's name, address, one-line summary, boiler and warning flags without reading the transcript.
**Architecture:**
- A `Reader` provider interface, with a rules implementation (default) and a Claude implementation (when `ANTHROPIC_API_KEY` is set).
- It runs after enquiry intake and enrichment, and stores results on `enquiries`.
- The inbox shows the results.
**Spec:** `docs/superpowers/specs/2026-11-28-voicemail-reader-design.md`

## Global Constraints
- Never send reader output to customers.
- The summary is at most 90 characters.
- Flags are limited to `gas_smell | no_heat | leak | vulnerable`.
- The Claude call has an 8s timeout and falls back to rules on any failure.

## Review Focus
1. **Messy or empty transcripts:** "", "um hello?", numbers only. No crash, nothing invented. Tested in Task 2.
2. **A name already set** (e.g. from the web form) is never overwritten. Tested in Task 4.
3. **Claude returns invalid JSON, a 500 or a timeout** → the rules result is used. Tested in Task 3.
4. **"Smell of gas" in a voicemail** → exactly one GAS SMELL text to Gary, even if retried or attached. Tested in Task 4.
5. **A false name from common phrases** ("it's the boiler", "this is urgent") must not become a name. Tested in Task 2.

### Task 1: Health endpoint
- `src/app/api/health/route.ts`, plus `src/server/health.ts` exporting `checkHealth(db): Promise<{ ok: boolean }>`.
- Test: `checkHealth` returns `{ok:true}` on a test db.

### Task 2: Rules reader
- `src/providers/types.ts`: `Reader.read(text: string): Promise<Reading>`, where `Reading` is `{ customerName: string | null; address: string | null; postcode: string | null; summary: string | null; boilerMake: string | null; flags: Flag[] }`.
- `src/providers/reader/rules.ts`: `rulesReader(): Reader`.
- Tests:
  - "Hi it's Mrs Patel, 14 Manor Road SE9 4AB, my Worcester combi isn't firing, no heating or hot water since this morning" → name "Mrs Patel", address "14 Manor Road", postcode "SE9 4AB", boiler "Worcester Bosch", flags [no_heat], summary starts "Worcester combi isn't firing".
  - "This is urgent, I can smell gas in the kitchen" → name null, flags include gas_smell.
  - "It's the boiler again, leaking all over the floor" → name null, flags [leak].
  - "My name is Tom Reed, elderly mum has no hot water" → name "Tom Reed", flags [no_heat, vulnerable].
  - "" → all null, flags [].

### Task 3: Claude reader
- `src/providers/reader/claude.ts`: `claudeReader(opts: { apiKey: string; model: string; fetchImpl?: typeof fetch; fallback: Reader }): Reader`. The prompt asks for JSON only; the response is validated with Zod (summary truncated to 90).
- `getProviders` adds `reader`: claude when `ANTHROPIC_API_KEY` is set, otherwise rules.
- Tests (stub fetch):
  - A valid JSON reply is parsed.
  - A 500 falls back to rules.
  - Invalid JSON falls back.
  - A timeout (AbortSignal) falls back.
  - The request has the headers `x-api-key` and `anthropic-version: 2023-06-01`.

### Task 4: Store and use readings
- Migration `0005_reading.sql`: `enquiries` gets `address text`, `summary text`, `boiler_make text`, and `flags text[] default '{}'`.
- `src/server/reading.ts`: `applyReading(db, p, eng, enquiryId, clock): Promise<Enquiry>`. It reads the transcript, sets name, address and postcode only where missing, and always sets summary, boiler and flags from the latest full transcript. It re-enriches if the postcode was added, and sends one GAS SMELL text (kind `gas_alert`).
- Call it after enrich in the recording handler, `processSms` and `submitWebEnquiry`.
- Tests:
  - A recording with the Patel text gives an enquiry with the name, address, summary and flags.
  - A web form name "Priya Shah" is not overwritten by text saying "it's Sam".
  - Two gas-smell recordings for the same caller give one gas_alert.

### Task 5: Inbox display and UAT
- `InboxRow` adds `summary` and `flags`. Rows show the name and summary, and flag badges.
- The detail page shows "What's wrong", address, boiler and flags.
- The UAT check R1 confirms the Patel voicemail shows "Mrs Patel" and "Gas smell" for a gas voicemail.
- README section on the reader and `ANTHROPIC_API_KEY`.
