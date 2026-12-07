import { z } from 'zod';
import { MAX_SURVEY_TEXT, isPriority, parseDate, parseMaterial, tidyPostcode, type Material, type ReadSurvey } from '@/domain/survey';
import type { SurveyReader } from '../types';

/*
 * L3: reads a works order with Claude when ANTHROPIC_API_KEY is set. One call, JSON out, checked with zod.
 * Any failure gives [] and Gary fills the review screen in by hand – nothing becomes a job without his tap.
 */

const INSTRUCTION = `You help a UK gas engineer read works orders, surveys and materials lists sent by letting agents and housing associations.
Extract facts from the document only. Never invent anything; use null (or an empty list) when something isn't stated.
A document can hold several works orders: return one entry per order.
Reply with JSON only, no prose, in exactly this shape:
{"orders": [{"client": string, "orderRef": string|null, "address": string, "postcode": string|null, "tenantName": string|null, "tenantPhone": string|null, "targetDate": string|null, "priority": "emergency"|"urgent"|"routine"|null, "works": string[], "materials": [{"item": string, "qty": number|null, "unit": string|null, "code": string|null, "raw": string}]}]}
- client: the company that sent the order (agent or housing association), "" if not shown.
- orderRef: their order, works order or PO number.
- address: the property's house number, street and town, without the postcode.
- targetDate: the date the work must be done by, as YYYY-MM-DD.
- works: each defect or task as one short line.
- materials: each item with its quantity, unit (e.g. "pack", only when it isn't a plain count), product code, and the line exactly as written in "raw". No prices.`;

const str = z.string().trim().catch('');
const nullStr = z.string().trim().min(1).nullable().catch(null);
const MaterialSchema = z.object({ item: z.string().trim().min(1), qty: z.number().positive().nullable().catch(null), unit: nullStr, code: nullStr, raw: z.string().trim().catch('') });
const OrderSchema = z.object({
  client: str, orderRef: nullStr, address: str, postcode: nullStr, tenantName: nullStr, tenantPhone: nullStr, targetDate: nullStr, priority: nullStr,
  works: z.array(z.string().trim().min(1)).catch([]),
  materials: z.array(z.unknown()).catch([]),
});
const ReplySchema = z.object({ orders: z.array(OrderSchema).max(20) });

function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON in reply');
  return JSON.parse(text.slice(start, end + 1));
}

/** Claude reads JPEG, PNG, WebP and GIF; other photos (e.g. HEIC) are left out. */
function imageType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

function tidy(o: z.infer<typeof OrderSchema>): ReadSurvey {
  const materials: Material[] = [];
  for (const m of o.materials) {
    const ok = MaterialSchema.safeParse(m);
    if (ok.success) materials.push({ ...ok.data, raw: ok.data.raw || ok.data.item });
    else if (typeof m === 'string') { const p = parseMaterial(m); if (p) materials.push(p); }
  }
  return {
    client: o.client,
    orderRef: o.orderRef,
    address: o.address,
    postcode: o.postcode ? tidyPostcode(o.postcode) : null,
    tenantName: o.tenantName,
    tenantPhone: o.tenantPhone,
    targetDate: o.targetDate ? parseDate(o.targetDate) : null,
    priority: isPriority(o.priority) ? o.priority : null,
    works: o.works,
    materials,
  };
}

export function anthropicSurveyReader(opts: { apiKey: string; model: string; fetchImpl?: typeof fetch; timeoutMs?: number }): SurveyReader {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    name: 'anthropic',
    async read(input) {
      const text = input.text?.trim().slice(0, MAX_SURVEY_TEXT) ?? '';
      const images = (input.images ?? []).map((data) => ({ data, type: imageType(data) })).filter((i): i is { data: Uint8Array; type: string } => !!i.type);
      if (!text && !images.length) return [];
      const content = [
        ...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: Buffer.from(i.data).toString('base64') } })),
        { type: 'text', text: text ? `The works order:\n\n${text}` : 'The works order is in the photos above.' },
      ];
      const ctrl = new AbortController();
      // Gary is waiting on the screen, so give it time – but not forever.
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 60_000);
      try {
        const res = await doFetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': opts.apiKey, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model: opts.model, max_tokens: 4000, system: INSTRUCTION, messages: [{ role: 'user', content }] }),
        });
        if (!res.ok) throw new Error(`Claude API ${res.status}`);
        const body = (await res.json()) as { content?: { type: string; text?: string }[] };
        const reply = body.content?.find((c) => c.type === 'text')?.text ?? '';
        return ReplySchema.parse(extractJson(reply)).orders.map(tidy);
      } catch (e) {
        console.error('Survey reader failed, Gary fills it in:', (e as Error).message);
        return [];
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
