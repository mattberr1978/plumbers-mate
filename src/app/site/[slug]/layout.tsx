import localFont from 'next/font/local';

/*
 * The engineer website's two faces, loaded with next/font: preloaded, and with a size-matched
 * fallback so the big headline doesn't jump when the font arrives (W2: mobile Lighthouse ≥ 95).
 * Same font files and names as the design tokens; only the website's pages use these.
 */
const display = localFont({
  src: '../../../../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2',
  weight: '200 800',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'sans-serif'],
});
const sans = localFont({
  src: '../../../../node_modules/@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2',
  weight: '100 900',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
});

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="contents" style={{ '--font-display': display.style.fontFamily, '--font-sans': sans.style.fontFamily } as React.CSSProperties}>
      {children}
    </div>
  );
}
