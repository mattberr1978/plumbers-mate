import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// Plain JS script (typed by JSDoc) run by Render's cron jobs with no build step.
import { runCronJobs } from '../../scripts/run-cron.mjs';

type Call = { url: string; init: RequestInit };

function fakeFetch(status: (url: string) => number) {
  const calls: Call[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const s = status(url);
    return new Response(s === 200 ? 'Digest: 1 sent' : 'Unauthorized', { status: s });
  };
  return { calls, fetch };
}

describe('S7 run-cron script', () => {
  it('calls each job on the app with the cron secret', async () => {
    const { calls, fetch } = fakeFetch(() => 200);
    const ok = await runCronJobs({ appUrl: 'https://example.test/', secret: 's3cret', jobs: ['digest', 'reviews'], fetch, log: () => {} });
    expect(ok).toBe(true);
    expect(calls.map((c) => c.url)).toEqual(['https://example.test/api/cron/digest', 'https://example.test/api/cron/reviews']);
    for (const c of calls) {
      expect(c.init.method).toBe('POST');
      expect((c.init.headers as Record<string, string>).authorization).toBe('Bearer s3cret');
    }
  });

  it('carries on with the other jobs when one fails, then reports failure', async () => {
    const { calls, fetch } = fakeFetch((url) => (url.endsWith('/digest') ? 500 : 200));
    const ok = await runCronJobs({ appUrl: 'https://example.test', secret: 's', jobs: ['digest', 'reviews'], fetch, log: () => {}, retryDelayMs: 0 });
    expect(ok).toBe(false);
    expect(calls.filter((c) => c.url.endsWith('/reviews'))).toHaveLength(1);
  });

  it('tries a failed job once more (the app may be restarting after a deploy)', async () => {
    let n = 0;
    const { calls, fetch } = fakeFetch(() => (n++ === 0 ? 503 : 200));
    const ok = await runCronJobs({ appUrl: 'https://example.test', secret: 's', jobs: ['digest'], fetch, log: () => {}, retryDelayMs: 0 });
    expect(ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('never prints the secret', async () => {
    const lines: string[] = [];
    const { fetch } = fakeFetch(() => 401);
    await runCronJobs({ appUrl: 'https://example.test', secret: 'top-secret-value', jobs: ['digest'], fetch, log: (l: string) => lines.push(l), retryDelayMs: 0 });
    expect(lines.join('\n')).not.toContain('top-secret-value');
    expect(lines.join('\n')).toContain('digest');
  });

  it('refuses to run without the app address, the secret or a job', async () => {
    const { fetch } = fakeFetch(() => 200);
    await expect(runCronJobs({ appUrl: '', secret: 's', jobs: ['digest'], fetch, log: () => {} })).rejects.toThrow(/APP_URL/);
    await expect(runCronJobs({ appUrl: 'https://x.test', secret: '', jobs: ['digest'], fetch, log: () => {} })).rejects.toThrow(/CRON_SECRET/);
    await expect(runCronJobs({ appUrl: 'https://x.test', secret: 's', jobs: [], fetch, log: () => {} })).rejects.toThrow(/job/);
  });
});

describe('S7 Render cron jobs', () => {
  const route = readFileSync('src/app/api/cron/[job]/route.ts', 'utf8');
  const appJobs = [...route.matchAll(/job === '([a-z-]+)'/g)].map((m) => m[1]);

  for (const [file, web] of [
    ['render.yaml', 'plumbers-mate'],
    ['render-live.yaml', 'plumbers-mate-live'],
  ] as const) {
    const text = readFileSync(file, 'utf8');
    const crons = text.split(/\n  - type: /).filter((s) => s.startsWith('cron'));

    it(`${file}: every timer the app has is scheduled, and nothing else`, () => {
      expect(appJobs.length).toBeGreaterThanOrEqual(6);
      const scheduled = crons.flatMap((c) => (c.match(/startCommand: node scripts\/run-cron\.mjs ([a-z -]+)/)?.[1] ?? '').trim().split(/\s+/));
      expect([...scheduled].sort()).toEqual([...appJobs].sort());
    });

    it(`${file}: each timer takes the address and secret from its own web service`, () => {
      expect(crons.length).toBeGreaterThan(0);
      for (const c of crons) {
        expect(c).toMatch(/schedule: "[^"]+"/);
        for (const key of ['APP_URL', 'CRON_SECRET']) {
          expect(c).toMatch(new RegExp(`- key: ${key}\\n\\s+fromService:\\n\\s+type: web\\n\\s+name: ${web}\\n\\s+envVarKey: ${key}`));
        }
      }
    });

    it(`${file}: customer texts only go out in the daytime (UK)`, () => {
      for (const c of crons) {
        const [min, hour] = c.match(/schedule: "([^"]+)"/)![1].split(' ');
        expect(min).toMatch(/^(\d+|\*\/\d+)$/);
        if (/reminders|reviews|digest/.test(c.match(/startCommand: (.*)/)![1])) {
          // Render schedules are UTC; London is UTC or UTC+1. Keep texts between 7am and 11pm London.
          const hours = hour.includes('-') ? hour.split('-').map(Number) : [Number(hour), Number(hour)];
          expect(hours[0]).toBeGreaterThanOrEqual(7);
          expect(hours[1]).toBeLessThanOrEqual(21);
        }
      }
    });
  }
});
