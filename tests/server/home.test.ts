import { describe, it, expect, afterEach, vi } from 'vitest';
import { homeLinks } from '@/server/home';

afterEach(() => vi.unstubAllEnvs());

describe('the front page', () => {
  it('shows the demo links in the demo', () => {
    vi.stubEnv('PROVIDERS', 'fake');
    const h = homeLinks();
    expect(h.intro).toContain('Demo mode');
    expect(h.links.map((l) => l.href)).toEqual(['/site/gary-gas', '/login', '/admin/sim', '/admin/metrics']);
  });

  it('on the live copy only offers the engineer log-in', () => {
    vi.stubEnv('PROVIDERS', 'twilio');
    const h = homeLinks();
    expect(h.intro).not.toMatch(/demo/i);
    expect(h.links).toEqual([{ href: '/login', label: 'Engineer login' }]);
  });
});
