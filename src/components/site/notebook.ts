import type { Branding } from '@/domain/types';

/**
 * W3 "Engineer's notebook" website palette (from docs/design/website-notebook/mock.html).
 * The same values live as site tokens in globals.css; this copy is for the contrast checks and per-engineer colour.
 */
export const NOTEBOOK = {
  navy: '#1f2d36',
  pipe: '#e0a526',
  pipeInk: '#6b4a05',
  paper: '#f6f1e7',
  ink: '#1b2328',
  dim: '#5c6870',
  safe: '#1f7a4d',
  gasRed: '#b3261e',
  onNavy: '#cfd8dc',
} as const;

/** Shared heading styles: a small pipe-dash kicker, then a big condensed heading. */
export const nbKicker = 'nb-kicker font-nb-head text-[15px] leading-none font-semibold tracking-[0.16em] text-pipe-ink uppercase';
export const nbH2 = 'mt-2.5 mb-6 font-nb-head text-[clamp(40px,7vw,64px)] leading-[0.95] font-extrabold uppercase';
/** Hard ink border with an offset shadow, instead of a soft card. */
export const nbCard = 'rounded-[14px] border-2 border-nb-ink bg-white shadow-hard';

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The engineer's own colour for the "gas pipe" (strip, buttons, pipe lines), if navy text on it still passes AA (4.5:1);
 * otherwise the standard gas-pipe yellow. Text on the pipe colour is always navy, never white.
 */
export function pipeColour(colour: string | undefined): string {
  const c = (colour ?? '').trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(c)) return NOTEBOOK.pipe;
  return contrastRatio(c, NOTEBOOK.navy) >= 4.5 ? c : NOTEBOOK.pipe;
}

/** CSS variables set on the website's outer element so every page uses the engineer's pipe colour. */
export function siteVars(branding: Pick<Branding, 'primaryColor'>): Record<string, string> {
  return { '--color-pipe': pipeColour(branding.primaryColor) };
}
