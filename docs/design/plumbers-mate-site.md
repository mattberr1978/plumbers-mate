# Plumbers Mate – product site design (the front page at `/`)

Separate from `DESIGN.md`, which covers the engineers' own websites (Gary Gas). This file covers the page that sells Plumbers Mate to gas engineers.

**Direction: "the app, on the van".** The page should look like the app it sells, and like the van it lives in: dark slate, a pipe-yellow mark, and an enamel-white work surface. It should be blunt and practical, made for a man reading on his phone in a builders' merchant car park. It has no gradients, no glass, no stock photos of smiling plumbers, and no rows of identical feature cards. Trust comes from showing the real app screens and the real texts a customer gets.

Not based on comparing real sites (UXKIN isn't connected). The choices follow the app's own tokens (`src/app/globals.css`), so moving from the front page into the app feels seamless.

**Message (24 Dec 2026):** "Get through your contract list without losing your own customers." The reader is a self-employed Gas Safe engineer on a contractor's list by day who wants more private work.

## Page order: his day
1. **Hero:** the headline, and a phone showing both halves at once (next stop with Done / No access, "Text sent to your caller").
2. **Morning:** paste your list, get your route.
3. **While you're on the list:** callers get a text back, big jobs reach you.
4. **Last job done:** copy the tally, then ring your own customers.
5. **Small print of the offer:** private certificates and invoices; built with Gary (and his quote slot).
6. **Questions**, then the **early access form** last, so the page ends on its one action.

Aim for about 6–7 phone screens at 390px. Two or three facts a section, each two lines or so.

**Honesty rules:** no price, invented numbers, savings, reviews or customer counts. Never name a contractor, or suggest one endorses us. He *copies* the tally; nothing is sent to a contractor's system. Say plainly what isn't live yet (the text back) in the section that sells it. The phones show one made-up day (18 jobs: 16 done, 2 no access), labelled as an example.

## Colour (existing tokens, no new ones)
| Token | Value | Role |
|---|---|---|
| `van` | `#1f2d36` | Hero and footer background, headings on light |
| `van-2` | `#2c3d48` | Raised panels on van |
| `on-van` | `#cfd8dc` | Body text on van (9.8:1) |
| `enamel` | `#f2f4f3` | Page background |
| `paper` | `#ffffff` | Cards, phone screens |
| `steel` | `#cfd6d9` | Borders and dividers |
| `dim` | `#56656d` | Secondary text on enamel (5.5:1) |
| `pipe` | `#e0a526` | **The one action colour**: primary buttons (van text on pipe, 6.4:1) and the mark. Never text on light |
| `pipe-ink` | `#6b4a05` | Yellow-family text on light, e.g. eyebrows (7.3:1) |
| `alarm` | `#c62f25` | Only inside the phones: "No access" and "Missed call", as in the app |
| `cold` | `#2b63c6` | AM stops inside the phones, as in the app (PM stops are `go`) |
| `go` | `#1f7a4a` | Done, PM stops and "Text sent" inside the phones |

## Type
- **Display:** Barlow Condensed 600/700, uppercase only for short eyebrows. Hero 44/46 on mobile, 56/58 on tablet and 72/72 on desktop. Section heads 32/36 and 48/52.
- **Body:** Atkinson Hyperlegible 400/700, 18/28 (never below 15; nothing in a phone picture below 13). It was chosen for readers with low vision, which suits people reading in a van cab.
- Line length is at most about 60 characters.

## Layout
- Content max width is 70rem, with 20px gutters. Section padding is 44px on mobile and 96px on desktop.
- The **signature element** is the **phone frame**: app-style screens drawn in HTML (`src/components/landing/phone.tsx`) in a simple rounded dark phone outline. Each is one labelled picture to a screen reader. On mobile the three in the story run off the bottom of their section, which keeps the page short. Every feature section is asymmetric: words on one side and a phone on the other, alternating sides on desktop and stacked (phone after words) on mobile.
- On mobile, a sticky bottom bar holds the one primary action, and steps aside while the form is on screen.

## Components
- **Primary button:** `pipe` background, `van` text, Barlow Condensed 700 at 22px, 56px tall, 12px radius. Hover darkens pipe 8%. Focus shows a 3px white ring plus a 3px van outline (visible on both van and enamel).
- **Secondary:** a 2px border in the current text colour, transparent background.
- **SMS bubble:** customer messages are grey (`steel`) on the left and Gary's are `van` with white text on the right, with 18px radius and a small time stamp in `dim`.
- **Fact row:** a small pipe-yellow square bullet and one plain sentence. Used instead of feature cards.
- Light only (the app has no dark mode). The page respects `prefers-reduced-motion`; the only motion is a gentle fade-in of the SMS bubbles and alerts.
