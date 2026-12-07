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
});
