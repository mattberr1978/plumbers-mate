import { isBigJob } from '@/domain/bigjob';
import { extractPostcode } from '@/domain/postcode';
import { FLAGS, type Flag, type ReadContext, type Reader, type Reading } from '../types';

/* A free, deterministic reader used in the demo and as the fallback for Claude. */

const NAME_WORD = "[A-Z][a-z'-]+";
const TITLE = '(?:Mr|Mrs|Ms|Miss|Dr)\\.?';
const INTRO = new RegExp(`\\b(?:[Ii]t'?s|[Tt]his is|[Mm]y name is)\\s+((?:${TITLE}\\s+${NAME_WORD})|(?:${NAME_WORD}(?:\\s+${NAME_WORD})?))`);
const TITLED = new RegExp(`\\b(${TITLE}\\s+${NAME_WORD})`);
const HERE = new RegExp(`\\b(${NAME_WORD}(?:\\s+${NAME_WORD})?) here\\b`);
const NOT_NAMES = new Set(['Hi', 'Hello', 'Morning', 'Afternoon', 'Evening', 'Just', 'Calling', 'Urgent', 'Regarding', 'About', 'Me', 'British', 'Your', 'The', 'Boiler', 'Again', 'Only', 'Still']);

// "number 40 on Brightside Road"
const NUMBER_ON = /\bnumber (\d{1,4}[A-Za-z]?) on ((?:[A-Z][a-z]+\s+){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Close|Lane|Way|Drive|Gardens|Grove|Crescent|Place|Hill|Park|Terrace|Court|Rise|Mews|Walk|Row|Square))\b/;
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

const FLAG_RULES: Record<Flag, { test(text: string): boolean }> = {
  gas_smell: /\b(smell(?:s|ing)?(?: of| like)? gas|gas smell|gas leak|whiff of gas|smell gas)\b/i,
  no_heat: /\b(no (?:heat|heating|hot water)|not (?:heating|firing|coming on)|isn'?t (?:heating|firing|coming on)|won'?t (?:come on|fire)|boiler'?s? (?:has )?(?:stopped|broken|died|packed in)|cold radiators|radiators (?:are |r )?(?:stone |freezing )?cold|freezing)\b/i,
  // "gas leak" is a gas smell, not a water leak.
  leak: /\b((?<!gas )leak(?:s|ing)?|dripping|drips?|water (?:everywhere|all over))\b/i,
  vulnerable: /\b(elderly|baby|newborn|disabled|pensioner|vulnerable|pregnant|toddler|infant|month old)\b|\b(?:i'?m|i am|aged|mum'?s|mum is|dad'?s|dad is|nan'?s|gran'?s) (?:[789]\d|1[01]\d)\b|\b[789]\d (?:years? old|yr old)/i,
  big_job: { test: isBigJob },
};

const FILLER = /^(?:hi|hello|hiya|morning|afternoon|evening|um+|er+|uh+|yeah|ok(?:ay)?|thanks?(?: you)?|cheers|bye|please (?:call|ring) (?:me )?back|call me back|ring me back|gary)[\s,.!?]*$/i;

const MAKE_WORDS = new Set(['Worcester', 'Bosch', 'Vaillant', 'Baxi', 'Ideal', 'Glow', 'Viessmann', 'Potterton', 'Vokera', 'Alpha', 'Ariston', 'Navien', 'Ferroli', 'Intergas', 'Keston', 'Remeha']);

/** Keep leading words that look like a name; reject the engineer's own name, boiler makes and verbs. */
function cleanName(raw: string, ctx: ReadContext): string | null {
  const words: string[] = [];
  for (const w of raw.trim().split(/\s+/)) {
    if (w.includes("'") || NOT_NAMES.has(w) || MAKE_WORDS.has(w) || /ing$/.test(w)) break;
    if (ctx.engineerFirstName && w.toLowerCase() === ctx.engineerFirstName.toLowerCase()) break;
    words.push(w);
  }
  if (!words.length) return null;
  if (/^(?:Mr|Mrs|Ms|Miss|Dr)\.?$/.test(words[0]) && words.length < 2) return null;
  return words.join(' ');
}

// Areas and sign-off words that end messages but aren't names.
const NOT_SIGNOFF = new Set(['Thanks', 'Thank', 'Cheers', 'Please', 'Ta', 'Asap', 'Urgent', 'Lee', 'Lewisham', 'Catford', 'Eltham', 'Blackheath', 'Greenwich', 'Bromley', 'Sidcup', 'Brockley', 'Sydenham', 'London', 'Today', 'Tomorrow', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
/** A lone capitalised word after the last comma/full stop, e.g. "…in Catford. Rob". */
const SIGNOFF = /[.,!?]\s*([A-Z][a-z'-]+)[.!]?\s*$/;

function findName(text: string, ctx: ReadContext): string | null {
  for (const re of [INTRO, TITLED, HERE]) {
    for (const m of text.matchAll(new RegExp(re.source, 'g'))) {
      const name = cleanName(m[1] ?? '', ctx);
      if (name) return name;
    }
  }
  const sign = text.match(SIGNOFF)?.[1];
  if (sign && !NOT_SIGNOFF.has(sign)) return cleanName(sign, ctx);
  return null;
}

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SPOKEN_POSTCODE = /\b(?:[A-Za-z0-9]\s+){4,}[A-Za-z0-9]\b/g;
const PLACE = '\u2316';
const WHO = '\u2318';

function summarise(text: string, name: string | null, address: string | null, postcode: string | null, engineer?: string): string | null {
  let t = ` ${text} `;
  for (const part of [address, postcode]) if (part) t = t.split(part).join(` ${PLACE} `);
  t = t.replace(SPOKEN_POSTCODE, ` ${PLACE} `);
  if (name) t = t.split(name).join(` ${WHO} `);
  const eng = engineer ? `|${esc(engineer)}` : '';
  t = t
    // "I'm at <address>", "for my flat at <address>", "I'm in Eltham <postcode>"
    .replace(new RegExp(`(?:\\b(?:I'?m|I am|we'?re|we are|I live)\\s+)?\\b(?:at|in|from|on)\\s+(?:[A-Z][a-z]+\\s+){0,2}(?=${PLACE})`, 'g'), ' ')
    // "this is <name>", "my name is <name>", "<name> here", "it's <name> again"
    .replace(new RegExp(`(?:\\b(?:this is|it'?s|my name is|I'?m|I am)\\s+)?${WHO}(?:\\s+(?:here|again|speaking|calling)\\b)?`, 'gi'), ' ')
    .split(PLACE).join(' ').split(WHO).join(' ')
    .replace(new RegExp(`^\\s*(?:(?:hiya|hi|hello|hey|alright|yeah|yes|um+|er+|morning|good (?:morning|afternoon|evening))\\b(?:\\s+(?:there|mate${eng}))?\\s*[,!.]?\\s*)+`, 'i'), ' ')
    .replace(/\b(?:hi|hello|hiya)\b[,!]?/gi, ' ')
    .replace(/\b(?:it'?s|this is|my name is)\s*(?=[,.]|$)/gi, ' ')
    .replace(/\+?\d[\d\s]{8,}\d/g, ' ');
  const segments = t.split(/[,;!?]+|\.(?!\d)/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x && !FILLER.test(x) && /[a-z]{3,}/i.test(x));
  if (!segments.length) return null;
  let out = segments.join(', ').replace(/^(?:my|our|the)\s+/i, '');
  if (out.split(' ').length < 2) return null;
  out = out[0].toUpperCase() + out.slice(1);
  if (out.length > 90) out = `${out.slice(0, 89).replace(/\s+\S*$/, '')}…`;
  return out;
}

export function readWithRules(text: string, ctx: ReadContext = {}): Reading {
  const clean = (text ?? '').trim();
  const customerName = findName(clean, ctx);
  const on = clean.match(NUMBER_ON);
  const address = clean.match(STREET)?.[1] ?? (on ? `${on[1]} ${on[2]}` : null);
  const pc = extractPostcode(clean);
  const postcode = pc && pc.includes(' ') ? pc : null;
  const boilerMake = MAKES.find(([re]) => re.test(clean))?.[1] ?? null;
  const flags = FLAGS.filter((f) => FLAG_RULES[f].test(clean));
  return { customerName, address, postcode, summary: summarise(clean, customerName, address, pc, ctx.engineerFirstName), boilerMake, flags };
}

export function rulesReader(): Reader {
  return { name: 'rules', read: async (text, ctx) => readWithRules(text, ctx) };
}
