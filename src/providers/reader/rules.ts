import { extractPostcode } from '@/domain/postcode';
import { FLAGS, type Flag, type Reader, type Reading } from '../types';

/* A free, deterministic reader used in the demo and as the fallback for Claude. */

const NAME_WORD = "[A-Z][a-z'-]+";
const TITLE = '(?:Mr|Mrs|Ms|Miss|Dr)\\.?';
const INTRO = new RegExp(`\\b(?:[Ii]t'?s|[Tt]his is|[Mm]y name is)\\s+((?:${TITLE}\\s+${NAME_WORD})|(?:${NAME_WORD}(?:\\s+${NAME_WORD})?))`);
const TITLED = new RegExp(`\\b(${TITLE}\\s+${NAME_WORD})`);
const HERE = new RegExp(`\\b(${NAME_WORD}(?:\\s+${NAME_WORD})?) here\\b`);
const NOT_NAMES = new Set(['Gary', 'Hi', 'Hello', 'Morning', 'Afternoon', 'Evening', 'Just', 'Calling', 'Urgent', 'Regarding', 'About']);

const STREET = /\b(\d{1,4}[A-Za-z]?\s+(?:[A-Z][a-z]+\s+){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Close|Lane|Way|Drive|Gardens|Grove|Crescent|Place|Hill|Park|Terrace|Court|Rise|Mews|Walk|Row|Square))\b/;

const MAKES: [RegExp, string][] = [
  [/\bworcester\b/i, 'Worcester Bosch'],
  [/\bvaillant\b/i, 'Vaillant'],
  [/\bbaxi\b/i, 'Baxi'],
  [/\bIdeal\b/, 'Ideal'],
  [/\bglow[- ]?worm\b/i, 'Glow-worm'],
  [/\bviessmann\b/i, 'Viessmann'],
  [/\bpotterton\b/i, 'Potterton'],
  [/\bvokera\b/i, 'Vokera'],
  [/\bAlpha\b/, 'Alpha'],
  [/\bariston\b/i, 'Ariston'],
  [/\bnavien\b/i, 'Navien'],
  [/\bferroli\b/i, 'Ferroli'],
  [/\bintergas\b/i, 'Intergas'],
  [/\bkeston\b/i, 'Keston'],
  [/\bremeha\b/i, 'Remeha'],
];

const FLAG_RULES: Record<Flag, RegExp> = {
  gas_smell: /\b(smell(?:s|ing)?(?: of)? gas|gas smell|smell gas)\b/i,
  no_heat: /\b(no (?:heat|heating|hot water)|not (?:heating|firing)|isn'?t (?:heating|firing)|boiler (?:has )?(?:stopped|broken|died)|cold radiators)\b/i,
  leak: /\b(leak(?:s|ing)?|dripping|water (?:everywhere|all over))\b/i,
  vulnerable: /\b(elderly|baby|newborn|disabled|pensioner|vulnerable|pregnant|toddler|infant)\b/i,
};

const FILLER = /^(?:hi|hello|hiya|morning|afternoon|evening|um+|er+|uh+|yeah|ok(?:ay)?|thanks?(?: you)?|cheers|bye|please (?:call|ring) (?:me )?back|call me back|ring me back|gary)[\s,.!?]*$/i;

function findName(text: string): string | null {
  for (const re of [INTRO, TITLED, HERE]) {
    const m = text.match(re);
    const name = m?.[1]?.trim();
    if (name && !NOT_NAMES.has(name.split(/\s+/)[0])) return name;
  }
  return null;
}

function summarise(text: string, name: string | null, address: string | null, postcode: string | null): string | null {
  let t = text;
  for (const part of [address, postcode, name]) if (part) t = t.split(part).join(' ');
  t = t.replace(/\b(?:hi|hello|hiya)\b[,!]?/gi, ' ')
    .replace(/\b(?:it'?s|this is|my name is)\s*(?=[,.]|$)/gi, ' ')
    .replace(/\+?\d[\d\s]{8,}\d/g, ' ');
  const segments = t.split(/[,.;!?]+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x && !FILLER.test(x) && /[a-z]{3,}/i.test(x));
  if (!segments.length) return null;
  let out = segments.join(', ').replace(/^(?:my|our|the)\s+/i, '');
  if (out.split(' ').length < 2) return null;
  out = out[0].toUpperCase() + out.slice(1);
  if (out.length > 90) out = `${out.slice(0, 89).replace(/\s+\S*$/, '')}…`;
  return out;
}

export function readWithRules(text: string): Reading {
  const clean = (text ?? '').trim();
  const customerName = findName(clean);
  const address = clean.match(STREET)?.[1] ?? null;
  const pc = extractPostcode(clean);
  const postcode = pc && pc.includes(' ') ? pc : null;
  const boilerMake = MAKES.find(([re]) => re.test(clean))?.[1] ?? null;
  const flags = FLAGS.filter((f) => FLAG_RULES[f].test(clean));
  return { customerName, address, postcode, summary: summarise(clean, customerName, address, pc), boilerMake, flags };
}

export function rulesReader(): Reader {
  return { name: 'rules', read: async (text) => readWithRules(text) };
}
