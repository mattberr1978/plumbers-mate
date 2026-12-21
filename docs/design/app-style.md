# The app's look – Run 9 "calm and clear"

Inspired by how Apple's own iPhone apps feel (Settings, Reminders, Calendar), not a copy of them: no Apple logos, icons, names or screenshots. Written for a gas engineer on a phone, in a van, with dirty hands.

## The five rules
1. **One job per screen, obvious in 3 seconds.** A large title says where you are. The one main action is the biggest thing on the screen. Everything else is smaller, further down, or folded.
2. **Grouped lists, not cards.** Content sits in inset white groups (`Group` in `src/components/ui/grouped.tsx`) on the cream background, 16px from the screen edge, with hairline dividers. Rows are at least 52px: bold first line, grey second line, a value on the right, then ›.
3. **Everything lines up.** 16px side margins everywhere; text in rows starts 16px inside the group. Spacing comes from 4 · 8 · 12 · 16 · 24 · 32 only. Radius 12px for groups and buttons, full-round for counts and chips. Nothing sits 1–3px off from its neighbour.
4. **Fold, don't delete; nest, don't stack.** Rare things go in a `FoldRow` (opens in place) or a nested page whose back link names where you came from. A screen never shows two long lists one after the other.
5. **Quiet by default.** One accent colour for actions (van slate). Red only for danger (gas smell, overdue, delete), green only for done or money in, ochre only for big jobs. No borders around things that are already in a group, no shadows, no all-caps except the small group headings.

## Type
- Font: the phone's own (`-apple-system`, `system-ui`, Roboto on Android). Barlow Condensed stays only for the large page titles and the big numbers (money, times) where it helps glanceability.
- Sizes: large title 30–34px bold · row title 17px semibold · body 17px · secondary 15px grey · group heading and footnotes 13px. Nothing below 13px.

## Buttons
- `primaryBtn` – filled, full width, 52px. At most one per screen.
- `secondaryBtn` – tinted, same size, for the alternative ("Not for me", "Later").
- `plainBtn` – coloured text for small actions ("Change", "Show all").
- Destructive actions are plain red text at the bottom of the screen, never a big red button, and always ask "Are you sure?" in place (no browser dialogs).

## Make them smile (small, never silly)
- Kind empty states: "All caught up – kettle on." not "No results".
- A clear tick and a few words after anything that saves ("Booked for Tue 9am ✓"), never a silent page change.
- Remember what they usually do and offer it first (the usual job length, the last-used day start, the customer's last job type).
- Do the arithmetic for them (totals, VAT, CIS, time until 1pm) and show it in words.

## Be smart, quietly
- Pick the obvious default so most screens need one tap: a customer with one home → that home; a booking from a day → that day; the first free slot → preselected.
- Hide what can't apply (no VAT row if not VAT-registered, no contract rows for a private-only engineer).
- Never ask for something the app already knows.

## Checks every Run 9 job keeps
- Height at 390×844 in the demo: the job gives a budget, checked by a journey (`document.body.scrollHeight / 844`).
- Tap targets ≥ 44px; contrast ≥ 4.5:1; every input has a visible label.
- No behaviour changes unless the job says so. All existing journeys still pass; change a selector only when a thing moved, never to weaken a check.
