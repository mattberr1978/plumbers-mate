import { XMLParser } from 'fast-xml-parser';

export type SimStep =
  | { type: 'say'; text: string }
  | { type: 'gather'; action: string; numDigits: number }
  | { type: 'record'; action: string }
  | { type: 'dial'; number: string; action?: string; screenUrl?: string }
  | { type: 'redirect'; url: string }
  | { type: 'hangup' };

type Node = Record<string, unknown> & { ':@'?: Record<string, string> };

const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', parseTagValue: false, trimValues: true });

function textOf(children: unknown): string {
  if (!Array.isArray(children)) return '';
  return children.map((c: Node) => (typeof c['#text'] === 'string' ? (c['#text'] as string) : '')).join('');
}

function walk(nodes: Node[], out: SimStep[]) {
  for (const node of nodes) {
    const attrs = node[':@'] ?? {};
    const tag = Object.keys(node).find((k) => k !== ':@');
    if (!tag) continue;
    const children = node[tag] as Node[];
    switch (tag) {
      case 'Say':
        out.push({ type: 'say', text: textOf(children) });
        break;
      case 'Gather':
        walk(children ?? [], out);
        out.push({ type: 'gather', action: attrs.action ?? '', numDigits: Number(attrs.numDigits ?? 1) });
        break;
      case 'Record':
        out.push({ type: 'record', action: attrs.action ?? '' });
        break;
      case 'Dial': {
        const num = (children ?? []).find((c) => 'Number' in c);
        out.push({
          type: 'dial',
          number: num ? textOf(num.Number) : textOf(children),
          action: attrs.action,
          screenUrl: num?.[':@']?.url,
        });
        break;
      }
      case 'Redirect':
        out.push({ type: 'redirect', url: textOf(children) });
        break;
      case 'Hangup':
        out.push({ type: 'hangup' });
        break;
      case 'Response':
        walk(children ?? [], out);
        break;
      default:
        break;
    }
  }
}

/** Turn TwiML into the steps the phone simulator shows. */
export function readTwiml(xml: string): SimStep[] {
  const out: SimStep[] = [];
  walk(parser.parse(xml) as Node[], out);
  return out;
}
