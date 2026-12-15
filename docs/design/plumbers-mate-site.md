# Plumbers Mate – product site design (the front page at `/`)

Separate from `DESIGN.md`, which covers the engineers' own websites (Gary Gas). This file covers the page that sells Plumbers Mate to gas engineers.

**Direction: "the app, on the van".** The page should look like the app it sells, and like the van it lives in: dark slate, a pipe-yellow mark, and an enamel-white work surface. It should be blunt and practical, made for a man reading on his phone in a builders' merchant car park. It has no gradients, no glass, no stock photos of smiling plumbers, and no rows of identical feature cards. Trust comes from showing the real app screens and the real texts a customer gets.

Not based on comparing real sites (UXKIN isn't connected). The choices follow the app's own tokens (`src/app/globals.css`), so moving from the front page into the app feels seamless.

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
| `alarm` | `#c62f25` | Only for the gas-smell example in the inbox screen |
| `go` | `#1f7a4a` | "Booked" ticks in the SMS examples |

## Type
- **Display:** Barlow Condensed 600/700, uppercase only for short eyebrows. Hero 48/50 on mobile and 76/76 on desktop. Section heads 34/38 and 48/52.
- **Body:** Atkinson Hyperlegible 400/700, 18/28 (never below 16). It was chosen for readers with low vision, which suits people reading in a van cab.
- Line length is at most about 60 characters.

## Layout
- Content max width is 70rem, with 20px gutters. Sections are 72px apart on mobile and 112px on desktop.
- The **signature element** is the **phone frame**: real app screens (rendered from the demo and saved as images), plus an SMS thread drawn in HTML, sitting in a simple rounded dark phone outline. Every feature section is asymmetric: words on one side and a phone on the other, alternating sides on desktop and stacked (phone after words) on mobile.
- On mobile, a sticky bottom bar holds the one primary action.

## Components
- **Primary button:** `pipe` background, `van` text, Barlow Condensed 700 at 22px, 56px tall, 12px radius. Hover darkens pipe 8%. Focus shows a 3px white ring plus a 3px van outline (visible on both van and enamel).
- **Secondary:** a 2px border in the current text colour, transparent background.
- **SMS bubble:** customer messages are grey (`steel`) on the left and Gary's are `van` with white text on the right, with 18px radius and a small time stamp in `dim`.
- **Fact row:** a small pipe-yellow square bullet and one plain sentence. Used instead of feature cards.
- Light only (the app has no dark mode). The page respects `prefers-reduced-motion`; the only motion is a gentle fade-in of the SMS bubbles.
