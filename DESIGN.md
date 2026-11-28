# Plumbers Mate – engineer site design

Direction: a local tradesperson who is clearly legitimate and easy to ring, not a national franchise. Plain, high-contrast, phone-first. Trust signals (Gas Safe number, areas, real reviews) lead; there's no stock imagery and nothing invented.

## Colour (light only)
| Role | Value | Use |
|---|---|---|
| ink | `#0f172a` (slate-900) | headings, hero background, primary buttons |
| body | `#334155` (slate-700) | body text |
| muted | `#64748b` (slate-500) | captions |
| surface | `#ffffff` / `#f8fafc` (slate-50) | page, alternating sections |
| accent | `#ea580c` (orange-600) | call-to-action buttons, eyebrow labels, the "boiler installs" highlight |
| accent-ink | `#ffffff` on accent | 4.5:1+ on orange-600 at bold 18px+ |
| danger panel | `#fef2f2` bg / `#991b1b` text | gas emergency line |
| success | `#166534` | form confirmation |

## Type
System stack (`ui-sans-serif, system-ui, …`); there are no web fonts so builds work offline. Sizes: h1 36/40 mobile → 48 desktop, h2 24–30, body 16–18. Weight 700 for headings and buttons.

## Shape and spacing
Radius 12px on controls and 16px on cards. Section padding is 48px mobile and 80px desktop. Max content width is 64rem. Tap targets are at least 48px tall.

## Components
- **Call button:** orange, full-width on mobile, with a phone glyph and the number spelled out.
- **Card:** white with a 1px slate-200 border, no shadow.
- **Form fields:** 1px border, 12px radius, 48px tall, visible focus ring in orange (`focus-visible:ring-2`).
- **Emergency strip:** red tint and always visible near the top.
