# Working hours and availability: design

_28 Nov 2026 · Approved by Matt to build with sensible defaults before Gary's feedback ("go ahead with sensible defaults")._

## Why
Gary's council hours probably vary, and he'll want an easy way to say when calls should ring him and when the answerphone takes over. Today that's fixed in code: Mon–Fri 15:00–19:00, call-backs "after 3pm", 20-second ring-through. Customers must never be promised a call-back time Gary can't keep.

## Goals
1. **Weekly hours.** Gary sets, per day, whether he takes private calls and between what times (30-minute steps). This weekly schedule is the single source of truth for:
   - when calls ring through to him;
   - what the customer text and voicemail promise;
   - when snoozed enquiries come back;
   - which days get the summary text.
2. **One-tap override for today:**
   - **I'm free now**: calls ring Gary even outside his hours.
   - **I'm busy**: calls go straight to the answerphone, even inside his hours.
   - Both last until midnight (London time), then revert to **Normal** (follow the hours). Gary can also pick Normal at any time.
3. **Away (holiday / days off):** "Away until <date>".
   - Calls don't ring through.
   - Customers are told Gary will call back "on Monday 8 December after 3pm (away until then)".
   - It ends automatically on that date.
4. **Ring-through settings:** on/off, and how many seconds before the answerphone (10–40, default 20).
5. **Summary text time:** default 15:00.
6. **Urgent no-heat alert:** on/off.

## Non-goals
- Syncing with Gary's council rota or calendar (diary phase).
- Different messages per day.
- More than one time window per day.

## Behaviour rules (all in London time)

**Ring through?**
- Away → no.
- Override busy (today) → no.
- Override free (today) → yes.
- Ring-through off → no.
- Otherwise → yes only if now is inside today's window.

**Call-back promise** (customer text, voicemail goodbye, missed-call text):
- **Away** → "on {Weekday d Month} after {start} (away until then)". The date is the first day with hours on or after the away date.
- **Inside today's window** (Gary just didn't answer) → "later today".
- **Before today's window starts** → "after {start} today".
- **Otherwise** → the next day with hours: "tomorrow after {start}" or "on {Weekday} after {start}".
- **No hours set at all** → "as soon as possible".

All of these fit the existing template "{first} will call you back {ackPhrase}" and stay gender-neutral.

**Voice menu:**
- When away: "{first} is away until {Weekday d Month}." replaces "{first} is on a job."
- Otherwise unchanged.

**Snooze** → the start of the next window after today, or after the away date if later.

**Summary text** → due on days that have hours, at the summary time.

**Website** → "call you back after {usual start}". The usual start is the most common start time across the week, with the earliest winning a tie.

## Defaults
Mon–Fri 15:00–19:00, Sat and Sun off. Ring-through on, 20 seconds. Summary 15:00. Urgent alert on. Override Normal. Not away.

These match the current behaviour, except one change: a call at 15:30 on a weekday that Gary doesn't answer used to be told "tomorrow after 3pm". It's now told "later today", which is what Gary would actually do.

## Data
Stored in `engineers.settings` (jsonb) as `answeringHours` (one window per day), plus:
- `ringThrough: boolean`
- `override: { mode: 'free' | 'busy', until: ISO } | null`
- `away: { until: 'YYYY-MM-DD' } | null`

`workdays` and `callbackFrom` are kept and re-derived on save for compatibility. Migration `0004` adds the new keys to existing rows.

## UI
- **Status bar** at the top of Gary's inbox: "Calls: following your hours (ringing you 3pm–7pm today)", with **Free now**, **Busy** and **Normal** buttons. When away: "Away until Mon 8 Dec · End now".
- **Settings page** at `/inbox/settings`:
  - The 7 days, each with an on/off switch and from/to times.
  - Ring-through on/off and seconds.
  - Summary time and urgent alert.
  - Away until (date) / clear.
  - Save.
- **Simulator** shows the engineer's current call status.
