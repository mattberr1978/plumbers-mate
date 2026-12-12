import { describe, it, expect } from 'vitest';
import { securityHeaders } from '@/lib/security-headers';

const get = (h: { key: string; value: string }[], k: string) => h.find((x) => x.key === k)?.value ?? '';

describe('securityHeaders', () => {
  const prod = securityHeaders(false);
  it('sets the full set', () => {
    for (const k of ['Content-Security-Policy', 'Strict-Transport-Security', 'X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy']) {
      expect(get(prod, k), k).not.toBe('');
    }
  });
  it('blocks framing and other origins by default', () => {
    const csp = get(prod, 'Content-Security-Policy');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(get(prod, 'X-Frame-Options')).toBe('DENY');
  });
  it('only allows eval in development', () => {
    expect(get(prod, 'Content-Security-Policy')).not.toContain('unsafe-eval');
    expect(get(securityHeaders(true), 'Content-Security-Policy')).toContain('unsafe-eval');
  });
  it('HSTS lasts at least a year', () => {
    expect(get(prod, 'Strict-Transport-Security')).toMatch(/max-age=(\d{8,})/);
  });
  it('keeps camera and mic for the app itself, no location', () => {
    const p = get(prod, 'Permissions-Policy');
    expect(p).toContain('geolocation=()');
    expect(p).toContain('camera=(self)');
    expect(p).toContain('microphone=(self)');
  });
  it('lets the round map load OpenFreeMap tiles in a worker, and nothing else new', () => {
    const csp = get(prod, 'Content-Security-Policy');
    expect(csp).toContain("connect-src 'self' https://tiles.openfreemap.org");
    expect(csp).toContain("img-src 'self' data: blob: https://tiles.openfreemap.org");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).not.toMatch(/script-src[^;]*https:/);
  });
});
