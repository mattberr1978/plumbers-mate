# E2 · Use the phone's own apps (Messages, WhatsApp, email, phone, maps) – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everywhere the app sends a customer a message or calls them, Gary can choose to do it from his phone's own apps – Messages, WhatsApp Business, email or the phone – with the words already written, plus one-tap directions and "save to contacts".

**Architecture:** One pure module builds the native links (`tel:`, `sms:`, `https://wa.me/`, `mailto:`, maps) and one client component, `SendVia`, shows a small chooser next to every existing send button. The existing "Send by text" (business number, tracked, replies land in the inbox) stays the default. Choosing a phone app opens it pre-filled; the app records "Sent via WhatsApp – not tracked" on the timeline so Gary still has a record. Files still go through D2's share sheet (links can't attach files).

**Tech Stack:** Next.js 15 (client components), Vitest, Playwright UAT.

**Spec:** Matt (7 Dec 2026): "add the email from phone using phone client … also use the phone's native WhatsApp, Text and phone for any features." Gary uses the WhatsApp Business app and is on O2.

## Global Constraints
- Feature flag `phoneApps`: `demo: true, live: false`.
- Link formats (exact):
  - Call: `tel:+447700900123`
  - Messages: `sms:+447700900123?&body=<encoded>` (the `?&` form works on both iPhone and Android)
  - WhatsApp: `https://wa.me/447700900123?text=<encoded>` (digits only, no `+`, UK numbers as 44…) – opens WhatsApp Business when that's the installed app
  - Email: `mailto:<address>?subject=<encoded>&body=<encoded>`
  - Directions: `https://www.google.com/maps/dir/?api=1&destination=<encoded address>` (opens Apple or Google Maps on the phone)
  - Contact card: a `.vcf` download (`BEGIN:VCARD … VERSION:3.0 … FN, TEL;TYPE=CELL, ADR, NOTE:Plumbers Mate customer … END:VCARD`)
- WhatsApp and Messages only offered for **mobile** numbers (`phoneKind === 'mobile'`); never offered for an opted-out number (show "This customer asked not to get texts").
- Chooser labels (exact): **Text from business number** (default, tracked) · **My Messages** · **WhatsApp** · **Email** · and for calls **Call as business** (existing bridge) · **Call from my phone**. Under the phone-app options, small print: "Sends from your own phone – replies come to you, not the inbox."
- Gary's last choice per kind of message is remembered on the device (localStorage, try/catch) and shown first next time.
- Messages longer than 1,000 characters are cut at a word with "…" for `sms:`/`wa.me` links (some phones refuse long links).

## Review Focus
1. **Landline customer** – only Call and Email offered; no WhatsApp/Messages buttons.
2. **No email address** – the Email option is hidden, not shown greyed out.
3. **Number formats** – `07700 900123`, `+44 7700 900123`, `0044…` all give `447700900123` for WhatsApp and `+447700900123` for tel/sms.
4. **Special characters** – £, ’, new lines and & survive in the pre-filled text (proper `encodeURIComponent`, `%0A` for new lines).
5. **Desktop browser** – `sms:` and `tel:` may do nothing; the chooser shows "Copy message" as a fallback that always works.

---

### Task 1: Link builders

**Files:**
- Create: `src/domain/phone-apps.ts`
- Test: `tests/domain/phone-apps.test.ts`

**Interfaces:**
- Consumes: `normalisePhone`, `phoneKind` from `src/domain/phone.ts`.
- Produces: `callLink(phone: string): string | null`; `smsLink(phone: string, body: string): string | null`; `whatsAppLink(phone: string, body: string): string | null` (null for non-mobile); `emailLink(to: string, subject: string, body: string): string | null`; `directionsLink(address: string): string`; `vCard(c: { name: string; phone: string | null; email: string | null; address: string | null }): string`; `trimForLink(body: string, max = 1000): string`.

- [ ] **Step 1: Failing tests** – the Review Focus cases 1, 3, 4 and:
```ts
expect(whatsAppLink('07700 900123', 'Hi Sam – £85.00 & thanks\nGary')).toBe('https://wa.me/447700900123?text=Hi%20Sam%20%E2%80%93%20%C2%A385.00%20%26%20thanks%0AGary');
expect(smsLink('+44 7700 900123', 'Hi')).toBe('sms:+447700900123?&body=Hi');
expect(whatsAppLink('020 7946 0000', 'Hi')).toBeNull();
expect(vCard({ name: 'Sam Smith', phone: '07700900123', email: null, address: '4 Elm Road, SE12 9XX' })).toContain('TEL;TYPE=CELL:+447700900123');
```
- [ ] **Step 2: Run** `npx vitest run tests/domain/phone-apps.test.ts` – FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat(E2): links for the phone's own apps`

### Task 2: `SendVia` chooser and "sent via" record

**Files:**
- Create: `src/components/inbox/send-via.tsx` (client), `src/server/sent-via.ts`
- Modify: `src/db/schema.ts` `MessageKind` += `'sent_via_phone'`; `src/domain/features.ts` (flag)
- Test: `tests/server/sent-via.test.ts`

**Interfaces:**
- Produces:
  - `<SendVia kind: string; phone: string | null; phoneKind: 'mobile' | 'landline' | 'withheld' | null; email: string | null; subject: string; body: string; optedOut: boolean; enquiryId: string | null; businessSend?: ReactNode />` – renders the existing business-number button (`businessSend`) first, then the phone-app options per Global Constraints, a **Copy message** fallback, and remembers the last choice (localStorage key `pm_sendvia_<kind>`).
  - Server action `recordSentViaPhone(enquiryId: string | null, via: 'messages' | 'whatsapp' | 'email' | 'call', kind: string, body: string)` → `logSentViaPhone(db, eng, …)` stores a `messages` row (direction `out`, kind `sent_via_phone`, body prefixed `[WhatsApp] `) so it shows on the enquiry timeline marked "not tracked".
- [ ] **Step 1: Failing tests:** `'records a WhatsApp send on the timeline'`; `'never records for another engineer'`.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement** (component calls the action then opens the link; never blocks opening if the record fails).
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat(E2): SendVia chooser and timeline record`

### Task 3: Use it everywhere a customer is messaged or called

**Files (modify):** enquiry page (call back, reply text, booking confirmation), Jobs page (On my way – C4, each job: **Directions**), remote troubleshooting step texts (Z1), fault finder "found it" text (Z2), invoice reminder (I2), document send (next to D2's Share), guest invite (L1), viewer invite (L4), customer page (**Directions**, **Save to contacts** → `/inbox/customers/[id]/vcard` route returning the `.vcf`).
**Create:** `src/app/(engineer)/inbox/customers/[id]/vcard/route.ts`, `scripts/uat-journeys/phone-apps.cjs`

- [ ] **Step 1: Write the journey:** `PA1` enquiry for a mobile caller shows Text from business number, My Messages, WhatsApp; the WhatsApp link is `https://wa.me/44…?text=` with the reply text; `PA2` a landline caller shows only Call and Copy message; `PA3` tapping WhatsApp adds "[WhatsApp] … – not tracked" to the timeline; `PA4` Jobs → Directions link has the job address; `PA5` Save to contacts downloads a `.vcf` with the customer's name; `PA6` flag off: none of these buttons.
- [ ] **Step 2: Run** the UAT – PA1–PA6 FAIL.
- [ ] **Step 3: Implement** – wrap each existing send in `<SendVia … businessSend={existing button}>`; keep every existing test id.
- [ ] **Step 4: Run** full UAT + `npm test` + `npx eslint .` – PASS.
- [ ] **Step 5: Commit** `feat(E2): phone apps on every message, call and address`
