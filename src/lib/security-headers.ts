// Security headers sent on every response (see next.config.ts).
// Next.js adds small inline scripts to each page, so script-src needs 'unsafe-inline'
// (a per-request nonce would force every page to be rendered fresh). Everything else is locked to our own site.
export function securityHeaders(dev: boolean): { key: string; value: string }[] {
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    // SR3: map tiles from OpenFreeMap (round map); MapLibre draws them in a worker.
    "img-src 'self' data: blob: https://tiles.openfreemap.org",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self' https://tiles.openfreemap.org${dev ? ' ws: wss:' : ''}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  return [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'geolocation=(), camera=(self), microphone=(self), payment=(), usb=()' },
  ];
}
