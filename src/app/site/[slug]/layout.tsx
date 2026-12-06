import localFont from 'next/font/local';

/*
 * The engineer website's two faces (W3 "engineer's notebook"), loaded with next/font: preloaded, and with a
 * size-matched fallback so the big headline doesn't jump when the font arrives (mobile Lighthouse ≥ 95).
 * Barlow Condensed for the signage-style headings, Atkinson Hyperlegible for reading. Only the website uses these.
 */
const head = localFont({
  src: [
    { path: '../../../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2', weight: '800' },
    { path: '../../../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2', weight: '600' },
  ],
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'sans-serif'],
});
const body = localFont({
  src: [
    { path: '../../../../node_modules/@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff2', weight: '400' },
    { path: '../../../../node_modules/@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff2', weight: '700' },
  ],
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
});

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="contents" style={{ '--font-nb-head': head.style.fontFamily, '--font-nb-body': body.style.fontFamily } as React.CSSProperties}>
      {children}
    </div>
  );
}
