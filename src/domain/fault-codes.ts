/**
 * Boiler fault codes: a short pointer for the callback, never a manual or a diagnosis.
 *
 * Only the commonest codes for the makes Gary is most likely to see (Assumed – see the question for
 * Gary in data/gary-questions.json). Each entry is written in our own words from the manufacturer's
 * own published installation/servicing manuals for the named model family, and links to the
 * manufacturer's site. Never copy entries from another website's fault-code list.
 *
 * Where a code means different things on different model families it goes in `varies` instead of
 * `codes`, and we say so rather than guess.
 */

export interface FaultCode {
  code: string;
  /** A few plain words: what the boiler is telling you. */
  meaning: string;
  /** 1–3 likely causes, most common first. */
  likely: string[];
  /** A lockout, no-flame or low-pressure code: the customer almost certainly has no heating. */
  noHeat: boolean;
}

export interface FaultMake {
  make: string;
  /** The model families the codes below are for. */
  families: string;
  /** The manufacturer's own site, where the manuals and fault help live. */
  source: string;
  /** Words that start a model name in a message ("Greenstar 30i"). */
  models: RegExp;
  codes: FaultCode[];
  /** Codes that mean different things on different models – left out on purpose. */
  varies: string[];
}

const fc = (code: string, meaning: string, likely: string[], noHeat = false): FaultCode => ({ code, meaning, likely, noHeat });

export const FAULT_MAKES: FaultMake[] = [
  {
    make: 'Worcester Bosch',
    families: 'Greenstar i, Si, CDi and 4000/8000 series',
    source: 'https://www.worcester-bosch.co.uk/support',
    models: /\b(greenstar\s+(?:\d{2,3}\s?(?:i|si|cdi|ri)\b|\w+(?:\s\d{2,3}\s?\w*)?)|(?:4000|8000)(?:\s?(?:life|style))?(?:\s\d{2}\w*)?)/i,
    codes: [
      fc('EA', 'no flame detected when lighting', ['gas supply off or low (check the meter and other gas appliances)', 'ignition or flame sensing electrode', 'blocked condensate pipe (often frozen)'], true),
      fc('E9', 'overheat – safety limit tripped', ['low water pressure or air in the system', 'pump not circulating', 'blocked heat exchanger or filter'], true),
      fc('CE', 'water pressure too low', ['pressure dropped below about 0.5 bar', 'a leak or weeping relief valve', 'expansion vessel needs recharging'], true),
      fc('A1', 'no water flow – pump running dry', ['low water pressure', 'pump seized or air-locked', 'closed valves or a blocked filter'], true),
      fc('C6', 'fan or air pressure fault', ['fan not running or wired loosely', 'blocked flue or air intake']),
      fc('E2', 'flow temperature sensor fault', ['sensor or its wiring']),
      fc('FD', 'reset pressed while locked out, or a power cut during a fault', ['press reset once; if it comes back, look for the first code']),
      fc('D5', 'flow sensor fault on the heating side', ['sensor or its wiring']),
    ],
    varies: [],
  },
  {
    make: 'Vaillant',
    families: 'ecoTEC plus and ecoTEC pro',
    source: 'https://www.vaillant.co.uk/homeowners/',
    models: /\b(ecotec\s+(?:plus|pro|exclusive)(?:\s\d{3}\w*)?|ecofit\s+(?:pure|sustain)(?:\s\d{3}\w*)?)/i,
    codes: [
      fc('F28', 'failed to light at start-up (lockout)', ['gas supply off or low', 'ignition electrode or lead', 'gas valve'], true),
      fc('F29', 'flame lost while running', ['gas supply dropping (meter or pipe size)', 'blocked condensate pipe', 'flue gases being drawn back in'], true),
      fc('F22', 'water pressure too low (dry fire)', ['pressure dropped – top up and look for a leak', 'pump not running', 'pressure sensor'], true),
      fc('F75', 'no pressure rise seen when the pump starts', ['low water pressure', 'pump or pressure sensor', 'air in the system'], true),
      fc('F20', 'overheat – safety limit tripped', ['poor circulation (pump, closed valves, sludge)', 'air in the system'], true),
      fc('F27', 'flame seen when the gas valve is shut', ['gas valve not closing', 'damp on the electrode or PCB']),
      fc('F0', 'flow temperature sensor fault', ['sensor unplugged or faulty', 'wiring']),
      fc('F1', 'return temperature sensor fault', ['sensor unplugged or faulty', 'wiring']),
      fc('F37', 'fan speed out of range', ['fan or its wiring', 'blocked flue']),
    ],
    varies: [],
  },
  {
    make: 'Baxi',
    families: 'Baxi 200/400/600/800 and Duo-tec',
    source: 'https://www.baxi.co.uk/help-and-advice',
    models: /\b((?:200|400|600|800)\s?(?:combi|system|heat)?(?:\s\d{2}\w*)?|duo-?tec(?:\s\d{2}\w*)?|ecoblue(?:\s\w+)?(?:\s\d{2}\w*)?|platinum(?:\s\d{2}\w*)?)/i,
    codes: [
      fc('E133', 'no flame – gas supply or ignition lockout', ['gas supply off or low', 'ignition electrode', 'blocked condensate pipe'], true),
      fc('E119', 'water pressure too low', ['pressure dropped – top up and look for a leak', 'pressure switch'], true),
      fc('E125', 'no circulation – the water isn’t moving', ['pump seized or air-locked', 'closed valves', 'low pressure'], true),
      fc('E110', 'overheat – safety limit tripped', ['poor circulation', 'air in the system', 'sludge'], true),
      fc('E160', 'fan fault', ['fan or its wiring', 'blocked flue']),
      fc('E20', 'heating flow sensor fault', ['sensor or its wiring']),
      fc('E28', 'flue sensor fault', ['sensor or its wiring']),
      fc('E130', 'flue overheat', ['blocked flue or heat exchanger', 'poor circulation']),
    ],
    varies: ['E118', 'E117'],
  },
  {
    make: 'Ideal',
    families: 'Logic, Logic+, Vogue and Esprit',
    source: 'https://idealheating.com/',
    models: /\b((?:logic|vogue|esprit|instinct|exclusive)\+?(?:\s(?:max\s)?(?:combi|system|heat)\d?)?(?:\s(?:c|s|h)?\d{2}\w*)?)/i,
    codes: [
      fc('L2', 'failed to light (ignition lockout)', ['gas supply off or low', 'blocked condensate pipe (often frozen)', 'ignition electrode or lead'], true),
      fc('F1', 'water pressure too low', ['pressure dropped – top up and look for a leak', 'expansion vessel'], true),
      fc('F2', 'flame lost while running', ['gas supply dropping', 'blocked condensate or flue'], true),
      fc('L1', 'no water flow or overheat', ['pump seized or air-locked', 'closed valves', 'low pressure'], true),
      fc('F3', 'fan fault', ['fan or its wiring']),
      fc('F4', 'flow temperature sensor fault', ['sensor or its wiring']),
      fc('F5', 'return temperature sensor fault', ['sensor or its wiring']),
      fc('L9', 'overheat lockout', ['poor circulation', 'air in the system'], true),
    ],
    varies: ['F9', 'L5'],
  },
  {
    make: 'Glow-worm',
    families: 'Energy, Ultimate3 and Easicom3',
    source: 'https://www.glow-worm.co.uk/',
    models: /\b((?:energy|ultimate\s?3?|easicom\s?3?|betacom\s?4?)(?:\s\d{2}\w*)?)/i,
    codes: [
      fc('F28', 'failed to light at start-up (lockout)', ['gas supply off or low', 'ignition electrode', 'gas valve'], true),
      fc('F29', 'flame lost while running', ['gas supply dropping', 'blocked condensate pipe'], true),
      fc('F22', 'water pressure too low (dry fire)', ['pressure dropped – top up and look for a leak', 'pump not running'], true),
      fc('F75', 'no pressure rise seen when the pump starts', ['low water pressure', 'pump or pressure sensor'], true),
      fc('F20', 'overheat – safety limit tripped', ['poor circulation', 'air in the system'], true),
      fc('F0', 'flow temperature sensor fault', ['sensor or its wiring']),
      fc('F1', 'return temperature sensor fault', ['sensor or its wiring']),
    ],
    varies: [],
  },
  {
    make: 'Viessmann',
    families: 'Vitodens 050-W, 100-W and 111-W',
    source: 'https://www.viessmann.co.uk/',
    models: /\b(vitodens\s?\d{3}(?:-w)?)/i,
    codes: [
      fc('F4', 'no flame signal', ['gas supply off or low', 'ignition or ionisation electrode', 'blocked condensate pipe'], true),
      fc('F2', 'overheat – safety limit tripped', ['poor circulation', 'low water pressure'], true),
      fc('F3', 'flame seen before the burner started', ['ionisation electrode', 'gas valve']),
    ],
    varies: ['A9', 'F9'],
  },
];

export interface FaultMatch {
  /** The code as we show it ("EA", "F28", "E133"). */
  code: string;
  make: string | null;
  model: string | null;
  /** The entry, when the make is known and the code is in our list. */
  entry: FaultCode | null;
  /** The code is known to mean different things on different models of this make. */
  varies: boolean;
  source: string | null;
  families: string | null;
}

const MAKE_WORDS: [RegExp, string][] = [
  [/\bworcester\b|\bgreenstar\b/i, 'Worcester Bosch'],
  [/\bvaillant\b|\becotec\b/i, 'Vaillant'],
  [/\bbaxi\b|\bduo-?tec\b/i, 'Baxi'],
  [/\bIdeal\b|\bideal (?:logic|vogue|boiler)/i, 'Ideal'],
  [/\bglow[- ]?worm\b/i, 'Glow-worm'],
  [/\bviessmann\b|\bvitodens\b/i, 'Viessmann'],
];

/** The make named in the text, or the reader's make, if it's one we have codes for. */
export function faultMake(text: string, readerMake?: string | null): FaultMake | null {
  const named = MAKE_WORDS.find(([re]) => re.test(text))?.[1] ?? readerMake ?? null;
  return FAULT_MAKES.find((m) => m.make === named) ?? null;
}

// Phone numbers and postcodes are blanked out first so "07700 900128" or "SE12 8AA" never look like codes.
const PHONE = /(?:\+44\s?|\b0)\d(?:[\s-]?\d){8,10}\b/g;
const POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi;
// "in SE12", "E9 area": a postcode district on its own.
const DISTRICT = /\b(?:in|at|near|round|around|postcode|district)\s+[A-Z]{1,2}\d{1,2}[A-Z]?\b|\b[A-Z]{1,2}\d{1,2}[A-Z]?\s+(?:area|way|side)\b/gi;
const TRIGGER = /\b(?:code|fault|error|showing|shows|saying|says|flashing|display(?:ing|s)?|reading|on the screen|lockout)\b/i;

interface Candidate { raw: string; code: string; triggered: boolean; numberOnly: boolean }

function candidates(text: string): Candidate[] {
  const clean = text.replace(PHONE, ' ').replace(POSTCODE, ' ').replace(DISTRICT, ' ');
  const out: Candidate[] = [];
  // "F28", "f 28", "F.28", "E119", "E 133", "L2", "EA", "L.F." – and "fault 22" / "error 133".
  const re = /\b(?:(fault|error|code)\s+(?:code\s+)?(?:no\.?\s*|number\s+)?(\d{1,3})\b|([A-Za-z])\.?\s?(\d{1,3})\b|([A-Z])\.?([A-Z])\b\.?)/g;
  for (const m of clean.matchAll(re)) {
    const before = clean.slice(Math.max(0, m.index - 20), m.index);
    const triggered = TRIGGER.test(before) || !!m[1];
    if (m[2]) out.push({ raw: m[0], code: m[2], triggered: true, numberOnly: true });
    else if (m[3]) {
      // A lone lower-case letter + number ("a 2 bed") only counts after a word like "code" or "showing".
      const upper = m[3] === m[3].toUpperCase();
      if (!upper && !triggered) continue;
      out.push({ raw: m[0], code: `${m[3].toUpperCase()}${m[4]}`, triggered, numberOnly: false });
    } else if (m[5]) {
      // Two capitals ("EA", "CE", "L.F."): only as written, never "ok" or "TV".
      const code = `${m[5]}${m[6]}`;
      if (['OK', 'TV', 'UK', 'AM', 'PM', 'HW', 'CH', 'GP', 'ID'].includes(code)) continue;
      out.push({ raw: m[0], code: m[0].includes('.') ? `${m[5]}.${m[6]}.` : code, triggered, numberOnly: false });
    }
  }
  return out;
}

function lookup(make: FaultMake, c: Candidate): FaultCode | null {
  const tries = c.numberOnly ? [`F${c.code}`, `E${c.code}`, `L${c.code}`] : [c.code, c.code.replace(/\./g, '')];
  for (const t of tries) {
    const hit = make.codes.find((x) => x.code === t);
    if (hit) return hit;
  }
  return null;
}

const CANON: Record<string, string> = { ecotec: 'ecoTEC', ecofit: 'ecoFIT', 'duo-tec': 'Duo-tec', duotec: 'Duo-tec', ecoblue: 'EcoBlue' };

function modelIn(text: string, make: FaultMake): string | null {
  const m = text.match(make.models)?.[1];
  if (!m) return null;
  return m
    .trim()
    .split(/\s+/)
    .map((w) => CANON[w.toLowerCase()] ?? (/\d/.test(w) ? w : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

/**
 * Find a boiler fault code in a voicemail, text or web form message.
 * Returns null when there's no code. A code with no known make comes back with `make: null` and no meaning.
 */
export function findFaultCode(text: string | null | undefined, readerMake?: string | null): FaultMatch | null {
  if (!text?.trim()) return null;
  const make = faultMake(text, readerMake);
  const cands = candidates(text);
  if (make) {
    // Prefer a code in our list, then one the customer flagged ("showing …"), then nothing.
    for (const c of cands) {
      const entry = lookup(make, c);
      if (entry) return { code: entry.code, make: make.make, model: modelIn(text, make), entry, varies: false, source: make.source, families: make.families };
    }
    const flagged = cands.find((c) => c.triggered);
    if (flagged) {
      const code = flagged.code;
      return { code, make: make.make, model: modelIn(text, make), entry: null, varies: make.varies.includes(code), source: make.source, families: make.families };
    }
    return null;
  }
  // No make we know: only a code the customer clearly called a code, or one that's in someone's list.
  const known = new Set(FAULT_MAKES.flatMap((m) => m.codes.map((x) => x.code)));
  const c = cands.find((x) => x.triggered) ?? cands.find((x) => !x.numberOnly && known.has(x.code) && x.code.length > 2);
  if (!c) return null;
  const otherMake = readerMake && !FAULT_MAKES.some((m) => m.make === readerMake) ? readerMake : null;
  return { code: c.code, make: otherMake, model: null, entry: null, varies: false, source: null, families: null };
}

const CHECK = 'Check the manufacturer’s instructions.';

/** One line for the inbox card and enquiry page. Always "likely", never a diagnosis. */
export function faultLine(f: FaultMatch): string {
  if (!f.make) return `Code ${f.code} – make not known`;
  if (f.entry) return `${f.make} · ${f.code} – ${f.entry.meaning}. Likely: ${f.entry.likely.slice(0, 3).map(shortCause).join(', ')}.`;
  if (f.varies) return `${f.make} · ${f.code} – means different things on different models. ${CHECK}`;
  return `${f.make} · ${f.code} – not in our short list. ${CHECK}`;
}

/** The first few words of a cause, for the one-line version. */
function shortCause(s: string): string {
  return s.replace(/\s*\(.*?\)/g, '').split(/ – | or /)[0].trim();
}

/** "Worcester Bosch Greenstar 30i – EA", ready to paste into a manuals app. */
export function faultCopyText(f: FaultMatch): string {
  const name = [f.make ?? 'Make not known', f.model].filter(Boolean).join(' ');
  return `${name} – ${f.code}`;
}

export const FAULT_FOOTER = `This is a likely cause from the code, not a diagnosis. ${CHECK}`;

/** Words that say the heating is fine after all – then a code doesn't make it "no heat". */
const HEATING_FINE = /\b(?:heating|hot water|radiators?)\b[\w\s']{0,25}\b(?:still|is|are)\s+(?:working|fine|ok(?:ay)?|on|warm|hot)\b/i;

/** A recognised lockout / no-flame / low-pressure code on a breakdown counts as no heat, unless they say it's still working. */
export function faultMeansNoHeat(f: FaultMatch | null, text: string | null | undefined): boolean {
  return !!f?.entry?.noHeat && !HEATING_FINE.test(text ?? '');
}
