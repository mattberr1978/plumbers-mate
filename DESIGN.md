# Engineer website design system

**Direction: trusted local tradesman.** The site should feel like a recommendation from a neighbour, not a national franchise. It should be warm, plain-spoken and personal, with Gary named and his patch named. Trust comes from facts (his Gas Safe number, the areas he covers, how call-backs work), never from invented claims. The design is built to look good without photos. When real photos of Gary or his van arrive, they go in the marked slots.

Not based on comparing real sites (UXKIN wasn't connected). These choices follow common practice for UK trade sites and Matt's brief: "looks generic, layout is dull".

These tokens live in `src/app/globals.css` (`@theme`). Pages use the names (`bg-cream`, `text-ink`, `bg-primary`), never raw hex values. The site is light only, with no dark mode.

## Colour
| Token | Value | Role |
|---|---|---|
| `ink` | `#14213d` | Headings, dark sections (hero, footer), primary text on cream. 15:1 on cream |
| `body` | `#3d4656` | Body text. 9:1 on cream |
| `muted` | `#5f6673` | Captions and secondary text. 5.4:1 on cream |
| `cream` | `#fbf8f3` | Page background: warmer than white |
| `paper` | `#ffffff` | Cards and form fields sitting on cream |
| `line` | `#e7e1d6` | Borders and dividers |
| `primary` | `#c2410c` | The single action colour: call and submit buttons, links. White text 5.2:1 |
| `primary-hover` | `#9a3412` | Hover and pressed states for primary |
| `primary-soft` | `#fff1e6` | Tinted panels such as the featured service and the callback strip |
| `accent` | `#f2b544` | Decoration only (flame mark, stars, small highlights). Never text on light backgrounds |
| `on-ink-muted` | `#c9cfdb` | Secondary text on ink. 10:1 |
| danger | `#991b1b` on `#fef2f2` | Gas emergency strip and form errors |
| success | `#166534` on `#f0fdf4` | Form confirmation |

## Typography
- **Display:** *Bricolage Grotesque* (variable, self-hosted via `@fontsource-variable`), weights 700–800, tight tracking (-0.02em). It's friendly and characterful without being cute. Used for headings, the logo wordmark and big numbers.
- **Body:** *Public Sans* (variable, self-hosted), weights 400/600/700. It's plain, very legible and British-gov-adjacent, so it reads as trustworthy.
- Both fonts are bundled, not fetched from Google, so builds work offline.

| Step | Size / line height | Use |
|---|---|---|
| display-xl | 44/48 mobile → 64/68 desktop | Hero headline |
| display-lg | 32/38 → 40/46 | Section headings |
| display-md | 22/28 | Card titles |
| lead | 19/30 | Hero intro, section intros |
| body | 17/27 | Paragraphs (never below 16px) |
| small | 15/22 | Captions, meta |
| label | 13/18, 700, uppercase, +0.08em | Eyebrows ("GAS SAFE REGISTERED") |

Line length is capped at about 65 characters (`max-w-prose`).

## Spacing and layout
- 4px base scale (Tailwind default). Sections are 64px apart on mobile and 96px on desktop. Content max width is 72rem with 20px gutters.
- Layouts are asymmetric on purpose: a split hero, one featured service plus a list, and a two-column contact section. Avoid centred stacks of identical cards.
- On mobile, a sticky bottom bar keeps **Call** and **Send enquiry** within thumb reach.

## Shape and depth
- Radius scale: `sm` 8px (chips, inputs), `md` 14px (buttons), `lg` 20px (cards), `xl` 28px (hero card).
- One shadow, `card`: `0 1px 2px rgb(20 33 61 / .06), 0 8px 24px -12px rgb(20 33 61 / .18)`. It's used on floating cards only (the hero trust card and the form card).
- Borders do the rest: 1px `line`.

## Components
- **Primary button:** `primary` background, white 700 text, 52–56px tall, `md` radius, phone icon on call buttons. Hover uses `primary-hover`. Focus shows a 3px `accent` ring with a 2px offset. Disabled is 60% opacity.
- **Secondary button:** transparent with a 1.5px border in the current text colour. On ink it's a cream border and text.
- **Quiet link:** `primary` text, underlined with a 2px offset. Hover uses `primary-hover`.
- **Inputs:** `paper` background, 1px `line` border, 48px tall, `sm` radius. Focus shows a 2px `primary` ring. Errors show `danger` text under the field, linked with `aria-describedby`.
- **Card:** `paper`, 1px `line` border, `lg` radius, 24px padding.
- **Trust card:** a `paper` card with the `card` shadow sitting on the ink hero. It lists facts as rows, each with an icon.
- **Header:** slim and sticky on cream: flame mark and wordmark on the left, call button on the right.
- **Footer:** ink background, business name, Gas Safe number, phone, privacy link.

## Imagery and icons
- **Icons:** [Lucide](https://lucide.dev), stroke 2, 20–24px, coloured `primary` or `ink`. No emoji in the site UI.
- **Logo mark:** a simple flame drawn in `accent` and `primary` inside an `ink` rounded square, with the business name as the wordmark in Bricolage. Swap in the engineer's own logo when one exists.
- **Photos:** none yet. Marked slots (hero side and "Meet Gary") show a tinted panel with an icon and a "photo of Gary / van goes here" note. That note is only visible in demo mode. No stock photos of other people's vans.
