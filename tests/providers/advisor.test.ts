import { describe, expect, it } from 'vitest';
import { anthropicAdvisor } from '@/providers/advisor/anthropic';
import { fakeAdvisor, type AdvisorInput } from '@/providers/advisor';

const input: AdvisorInput = { makeModel: 'Vaillant ecoTEC', faultCode: 'F28', codeMeaning: null, statement: 'No ignition', facts: { service: 'both' }, changes: [], ruledOut: [], tests: {}, history: [] };
const reply = (text: string, ok = true) => ((async () => new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status: ok ? 200 : 500 })) as () => Promise<Response>);

describe('Anthropic advisor', () => {
  it('reads the causes and keeps only answers that exist', async () => {
    let body = '';
    const fetchImpl = (async (_u: string, init: RequestInit) => { body = String(init.body); return reply('{"causes":[{"id":"gas-supply","label":"Low inlet pressure","why":"w","test":"Check inlet working pressure","cost":1,"expects":{"service":["both","bogus"],"nonsense":["x"]}}]}')(); }) as unknown as typeof fetch;
    const a = anthropicAdvisor({ apiKey: 'k', model: 'm', fallback: fakeAdvisor([]), fetchImpl });
    const c = await a.causes(input);
    expect(c).toEqual([expect.objectContaining({ id: 'ai-gas-supply', label: 'Low inlet pressure', cost: 1, expects: { service: ['both'] } })]);
    expect(JSON.parse(body).messages[0].content).toBe(JSON.stringify(input));
    expect(JSON.parse(body).system).toMatch(/never say "diagnosis"/i);
  });
  it('falls back to the rules on an error or a bad reply', async () => {
    const fb = fakeAdvisor();
    expect((await anthropicAdvisor({ apiKey: 'k', model: 'm', fallback: fb, fetchImpl: reply('', false) as unknown as typeof fetch }).causes(input)).length).toBeGreaterThan(5);
    expect((await anthropicAdvisor({ apiKey: 'k', model: 'm', fallback: fb, fetchImpl: reply('sorry, no') as unknown as typeof fetch }).causes(input)).length).toBeGreaterThan(5);
  });
  it('never keeps Gary waiting: a reply that never comes falls back to the rules within the time limit', async () => {
    const never = (() => new Promise<Response>(() => {})) as unknown as typeof fetch; // ignores the abort signal entirely
    const t0 = Date.now();
    const c = await anthropicAdvisor({ apiKey: 'k', model: 'm', fallback: fakeAdvisor(), fetchImpl: never, timeoutMs: 200 }).causes(input);
    expect(c.length).toBeGreaterThan(5);
    expect(Date.now() - t0).toBeLessThan(1500);
  });
  it('asks for a short answer so it comes back quickly', async () => {
    let body = '';
    const fetchImpl = (async (_u: string, init: RequestInit) => { body = String(init.body); return reply('{"causes":[]}')(); }) as unknown as typeof fetch;
    await anthropicAdvisor({ apiKey: 'k', model: 'm', fallback: fakeAdvisor(), fetchImpl }).causes(input);
    expect(JSON.parse(body).max_tokens).toBeLessThanOrEqual(900);
  });
});

describe('hard limit on AI calls', () => {
  it('answers with the fallback when the call stalls', async () => {
    const { withHardLimit } = await import('@/providers/hard-limit');
    const t0 = Date.now();
    expect(await withHardLimit(() => new Promise<string>(() => {}), 100, async () => 'rules', 'test')).toBe('rules');
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(await withHardLimit(async () => 'ai', 100, async () => 'rules', 'test')).toBe('ai');
  });
});
