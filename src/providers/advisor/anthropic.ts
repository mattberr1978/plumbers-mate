import { z } from 'zod';
import { CHANGE_IDS, FACTS, type Cause } from '@/domain/kt';
import type { Advisor, AdvisorInput } from './types';

/*
 * Fault finder suggestions from Claude (Anthropic API) when ANTHROPIC_API_KEY is set. It is given the
 * job facts only (AdvisorInput has no names, numbers or addresses). Any failure → the rules advisor.
 */

const INSTRUCTION = `You help a UK Gas Safe registered engineer narrow down a boiler or heating fault on site, using Kepner-Tregoe problem analysis.
You suggest LIKELY causes and what to TEST, quickest and cheapest first. Never say "diagnosis". Never give step-by-step gas work or dismantling procedures – say what to check and, for anything inside the appliance, "see the service procedure section in your manuals app".
Reply with JSON only, no prose: {"causes": [ ... up to 6 ... ]}. Each cause:
{"id": short-kebab-id, "label": up to 6 words, "why": one line why it fits, "test": one line what to check, "cost": 1|2|3 (1 = a look or a gauge reading, 3 = parts off), "found": lower-case phrase for "Found it – ..." e.g. "the condensate trap was blocked", "parts": string[] (usual parts, may be empty),
 "expects": for each question below the answers this cause would give (omit a question if it could be either)}
Questions and allowed answers:
${FACTS.map((f) => `- ${f.id}: ${f.options.map((o) => o.value).join(' | ')}`).join('\n')}`;

const CauseSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  why: z.string().max(200).catch(''),
  test: z.string().min(1).max(240),
  cost: z.union([z.literal(1), z.literal(2), z.literal(3)]).catch(2),
  found: z.string().max(100).optional().catch(undefined),
  parts: z.array(z.string().max(60)).max(5).optional().catch(undefined),
  expects: z.record(z.string(), z.array(z.string()).catch([])).catch({}),
  changes: z.array(z.enum(CHANGE_IDS as [string, ...string[]])).optional().catch(undefined),
});
const ReplySchema = z.object({ causes: z.array(z.unknown()).max(8) });

function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON in reply');
  return JSON.parse(text.slice(start, end + 1));
}

/** Keep only answers that exist for each question, so the ranking can trust them. */
function tidy(c: z.infer<typeof CauseSchema>): Cause {
  const expects: Cause['expects'] = {};
  for (const f of FACTS) {
    const want = c.expects[f.id]?.filter((v) => f.options.some((o) => o.value === v));
    if (want?.length) expects[f.id] = want;
  }
  return { ...c, id: `ai-${c.id}`, expects, changes: c.changes as Cause['changes'] };
}

export function anthropicAdvisor(opts: { apiKey: string; model: string; fallback: Advisor; fetchImpl?: typeof fetch; timeoutMs?: number }): Advisor {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    name: 'claude',
    async causes(input: AdvisorInput) {
      const limit = opts.timeoutMs ?? 10000;
      const ctrl = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      // A hard limit on the whole call (request and reading the reply), so a stalled connection can never hang Gary's page.
      const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { ctrl.abort(); reject(new Error(`no reply in ${limit}ms`)); }, limit); });
      const ask = async () => {
        const res = await doFetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': opts.apiKey, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model: opts.model, max_tokens: 900, system: INSTRUCTION, messages: [{ role: 'user', content: JSON.stringify(input) }] }),
        });
        if (!res.ok) throw new Error(`Claude API ${res.status}`);
        const body = (await res.json()) as { content?: { type: string; text?: string }[] };
        const reply = body.content?.find((c) => c.type === 'text')?.text ?? '';
        const causes = ReplySchema.parse(extractJson(reply)).causes.flatMap((c) => {
          const p = CauseSchema.safeParse(c);
          return p.success ? [tidy(p.data)] : [];
        });
        if (!causes.length) throw new Error('No usable causes');
        return causes;
      };
      try {
        return await Promise.race([ask(), timeout]);
      } catch (e) {
        console.error('Fault finder advisor failed, using rules:', (e as Error).message);
        return opts.fallback.causes(input);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
