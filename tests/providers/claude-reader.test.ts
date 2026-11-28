import { describe, it, expect, vi, afterEach } from 'vitest';
import { claudeReader } from '@/providers/reader/claude';
import { rulesReader } from '@/providers/reader/rules';
import { resolveProviders } from '@/providers';
import { createTestDb } from '@/db/client';

const TEXT = "Hi it's Mrs Patel, my Worcester combi isn't firing";
const reply = (obj: unknown, status = 200) =>
  new Response(JSON.stringify({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] }), { status, headers: { 'content-type': 'application/json' } });

const make = (fetchImpl: typeof fetch) => claudeReader({ apiKey: 'sk-test', model: 'claude-haiku-4-5', fetchImpl, fallback: rulesReader(), timeoutMs: 200 });

describe('Claude reader', () => {
  it('sends the right request and parses a JSON reply', async () => {
    const fetchImpl = vi.fn(async () => reply({ customerName: 'Mrs Anita Patel', address: null, postcode: null, summary: 'Worcester combi not firing', boilerMake: 'Worcester Bosch', flags: ['no_heat', 'bogus'] }));
    const r = await make(fetchImpl as unknown as typeof fetch).read(TEXT);
    expect(r).toEqual({ customerName: 'Mrs Anita Patel', address: null, postcode: null, summary: 'Worcester combi not firing', boilerMake: 'Worcester Bosch', flags: ['no_heat'] });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-test');
    expect((init.headers as Record<string, string>)['anthropic-version']).toBe('2023-06-01');
    expect(JSON.parse(init.body as string).model).toBe('claude-haiku-4-5');
  });

  it('truncates long summaries to 90 characters', async () => {
    const r = await make((async () => reply({ customerName: null, address: null, postcode: null, summary: 'x'.repeat(200), boilerMake: null, flags: [] })) as unknown as typeof fetch).read(TEXT);
    expect(r.summary!.length).toBeLessThanOrEqual(90);
  });

  it.each([
    ['a server error', async () => reply({ error: 'overloaded' }, 529)],
    ['invalid JSON', async () => reply('Sure! Here is the data: {oops')],
    ['a network failure', async () => { throw new Error('ECONNRESET'); }],
    ['a timeout', (_u: string, init: RequestInit) => new Promise((_r, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))))],
  ])('falls back to the rules reader on %s', async (_n, impl) => {
    const r = await make(impl as unknown as typeof fetch).read(TEXT);
    expect(r.customerName).toBe('Mrs Patel');
    expect(r.boilerMake).toBe('Worcester Bosch');
  });
});

describe('provider selection', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });
  it('uses Claude only when an API key is set', async () => {
    const db = await createTestDb();
    delete process.env.ANTHROPIC_API_KEY;
    expect(resolveProviders(db, 'fake').reader.name).toBe('rules');
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    expect(resolveProviders(db, 'fake').reader.name).toBe('claude');
  });
});
