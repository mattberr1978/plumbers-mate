import { z } from 'zod';
import { FLAGS, type Flag, type Reader, type Reading } from '../types';

/* Reads enquiries with Claude when ANTHROPIC_API_KEY is set. Any failure falls back to the rules reader. */

const INSTRUCTION = `You help a UK gas engineer triage customer voicemails, texts and web messages.
Extract facts from the message only. Never invent anything; use null when a field isn't stated.
Reply with JSON only, no prose, in exactly this shape:
{"customerName": string|null, "address": string|null, "postcode": string|null, "summary": string|null, "boilerMake": string|null, "flags": string[]}
- customerName: the caller's own name as they said it (e.g. "Mrs Patel"), not the engineer's.
- address: house number and street only, e.g. "14 Manor Road".
- postcode: a full UK postcode if stated, formatted like "SE9 4AB".
- summary: what's wrong or what they want, one plain line under 90 characters, no names or addresses.
- boilerMake: manufacturer if mentioned, e.g. "Worcester Bosch", "Vaillant", "Baxi".
- flags: any of "gas_smell" (they smell gas), "no_heat" (no heating or hot water), "leak", "vulnerable" (elderly, baby, disabled, pregnant, unwell).`;

const nullableString = z.string().trim().min(1).nullable().catch(null);
const ReplySchema = z.object({
  customerName: nullableString,
  address: nullableString,
  postcode: nullableString,
  summary: nullableString,
  boilerMake: nullableString,
  flags: z.array(z.string()).catch([]),
});

function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON in reply');
  return JSON.parse(text.slice(start, end + 1));
}

export function claudeReader(opts: { apiKey: string; model: string; fallback: Reader; fetchImpl?: typeof fetch; timeoutMs?: number }): Reader {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    name: 'claude',
    async read(text: string): Promise<Reading> {
      if (!text?.trim()) return opts.fallback.read(text);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 8000);
      try {
        const res = await doFetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': opts.apiKey, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model: opts.model, max_tokens: 300, system: INSTRUCTION, messages: [{ role: 'user', content: text.slice(0, 4000) }] }),
        });
        if (!res.ok) throw new Error(`Claude API ${res.status}`);
        const body = (await res.json()) as { content?: { type: string; text?: string }[] };
        const reply = body.content?.find((c) => c.type === 'text')?.text ?? '';
        const p = ReplySchema.parse(extractJson(reply));
        let summary = p.summary;
        if (summary && summary.length > 90) summary = `${summary.slice(0, 89).replace(/\s+\S*$/, '')}…`;
        return { ...p, summary, flags: FLAGS.filter((f: Flag) => p.flags.includes(f)) };
      } catch (e) {
        console.error('Claude reader failed, using rules:', (e as Error).message);
        return opts.fallback.read(text);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
