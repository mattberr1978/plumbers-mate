/**
 * RD / LC: reads the contractor's daily list however it was sent – one job per line, a few lines per job, numbered,
 * under AM / PM headings, copied out of WhatsApp or an email, or a CSV. Pure, so the browser and the server run the
 * same code: the browser reads the message (the raw text needn't leave the phone) and the server cleans what it gets.
 *
 * Privacy: tenants' names, phone numbers and emails are left out of everything returned in `stops`.
 * When it isn't sure whether some words are a name or part of an address, it leaves them out and says so.
 */
import type { JobType, ParsedStop, Slot } from './route-day';
import { extractPostcode, isFullPostcode } from './postcode';

export type ReasonCode = 'no_postcode' | 'half_postcode' | 'two_postcodes' | 'no_slot' | 'both_slots' | 'name' | 'duplicate' | 'no_number' | 'several' | 'cancelled' | 'after_signoff';
export interface Reason { code: ReasonCode; text: string }
export interface ReadStop extends ParsedStop { reasons: Reason[] }
export interface ListRead {
  stops: ReadStop[];
  /** Lines that weren't a job, a name or a phone number: shown so nothing goes missing quietly. Never saved. */
  skipped: string[];
  /** The message says these are for tomorrow. */
  tomorrow: boolean;
  /** Nothing on the list says AM or PM / has a postcode, so each job isn't flagged for it. */
  noSlots: boolean;
  noPostcodes: boolean;
  /** Headings for more than one day ("Monday … Tuesday …"). */
  manyDays: boolean;
}

const MAX_LINE = 8000;

// ---------- words ----------
const STREET = 'road|rd|street|st|lane|ln|avenue|ave|av|close|cl|drive|dr|way|hill|gardens?|gdns|grove|gro?v?|crescent|cres|terrace|terr?|place|pl|square|sq|rise|mews|park|walk|row|broadway|parade|pde|green|common|circus|vale|view|path|passage|yard|wharf|quay|embankment|hillside|villas|croft|mead|meadows?|fields?|bank|end|heath|gate|approach|bridge|alley|ride|chase|dene|wynd|loke|garth|highway|bypass|causeway|promenade|esplanade|boulevard|estate|orchard|link|reach|corner|kingsway|crest';
const BUILDING = 'house|hse|court|ct|lodge|towers?|mansions?|point|apartments?|apts?|heights|flats?|unit|block|room|studio|shop|floor|basement|maisonette|cottages?|farm|barn|hall|building|bldg|annexe|bungalow|manor|school|church|chapel|clinic|surgery|hostel|plot|rear|vicarage|rectory|hotel|centre|center|pub|arms|inn|office|garage|caravan|mill|stables|penthouse';
const streetWord = new RegExp(`[a-z'’.]+\\s+(?:${STREET})\\b|\\b(?:broadway|kingsway|highway|parade|embankment|esplanade|promenade)\\b`, 'i');
const buildingWord = new RegExp(`\\b(?:${BUILDING})\\b`, 'i');
/** A named building, so no house number is needed – but not "Church Lane". */
const namedBuilding = new RegExp(`\\b(?:${BUILDING})\\b(?!\\s+(?:${STREET})\\b)`, 'i');
const placeWord = new RegExp(`\\b(?:${STREET}|${BUILDING}|upper|lower|north|south|east|west|new|old|great|greater|little|central|upon|on|under|by|le|the|saint|bay|sea|town|village|wood|woods|ford|castle|palace|wells|midlands|yorkshire|sussex|keynes|hempstead|city|borough|norwood|cross|abbey|island|isle|beach|marsh|moor|port|valley|junction|lynn|edmunds|regis|spa|newington|oak|sisters|thames)\\b`, 'i');
/** One word on its own that reads like a town ("Balham", "Lee"). Anything else on its own might be a surname. */
const TOWN = /^(?:london|lee|kent|surrey|essex|hackney|stepney|putney|chelsea|battersea|mayfair|soho|pimlico|vauxhall|lambeth|southwark|penge|erith|plaistow|bow|poplar|shoreditch|harrow|hounslow|brent|leeds|york|hull|slough|bristol|cardiff|leicester|coventry|liverpool|glasgow|bath|exeter|plymouth|nunhead|dagenham|barking|ilford|romford|bexley|bromley|merton|morden|mitcham|sutton|croydon|clapham|kew|sheen|barnes|streatham|lewisham|sydenham|dulwich|oxford|cambridge|brighton|hove|dover|poole|crewe|bolton|bury|wigan|leigh|chester|lincoln|derby|stoke|walsall|dudley|swindon|gloucester|swansea|newport|[a-z]{2,}(?:ham|ton|don|den|ford|bury|wood|wich|wick|ley|field|worth|stead|minster|gate|mouth|bridge|chester|hurst|borough|burgh|hithe|well|ing|sey|ney|low|mere|combe|hill|side|church|dale|pool))$/i;

/** After a number, these mean it's a count or a note, not a house number. */
const COUNT = 'jobs?|calls?|am|pm|x|appointments?|appts?|address(?:es)?|properties|stops?|visits?|mins?|minutes?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|of|in|on|at|to|for|and|or|total|more|left|today|tomorrow|boilers?|bed(?:room)?s?|dogs?|cats?|rads?|radiators?|services?|repairs?|lgsrs?|cp12s?|checks?|old|people|adults?|kids|children|miles?|times?|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|st|nd|rd|th';
const HOUSE_NO = `\\d{1,4}[a-z]?(?:\\s*[-/&]\\s*\\d{1,4}[a-z]?)?`;
const numberStart = new RegExp(`^${HOUSE_NO},?\\s+(?!(?:${COUNT})\\b)[a-z'’]{2,}`, 'i');
const unitStart = /^(?:flat|unit|apt|apartment|room|studio|shop|plot|maisonette|block|basement|ground floor|first floor|second floor|third floor|top floor|gff|fff)\b/i;
const NOTE = /\b(?:key ?safe|keys?|code|access|gate code|buzzer|intercom|parking|permit|dogs?|knock|please|pls|note|vulnerable|careful|call|ring|text|phone|let me know|any (?:problems|issues|questions)|you|your|we|i'?ll|don'?t|can'?t|boiler|radiators?|cooker|hob|meter|heating|hot water|pressure|thermostat|flue|cylinder|valve|certificate|certs?|parts?|void|cap(?:ped)?|uncap|tenant|landlord|due|urgent|priority|overdue|invoice|portal|expired?)\b/i;
const TITLES = 'mr|mrs|miss|ms|mx';
const HONOURS = 'dr|prof|professor|rev|reverend|sir|lady|lord|master|madam|captain|father';
const LABELS = 'tenants?|occupiers?|occupants?|residents?|customers?|clients?|householder|leaseholder|contact|names?|attn|fao|c/o';

const FIRST_NAMES = new Set(('aaron abdul abdullah abigail adam adrian ahmed aisha alan albert alex alexander alexandra alfie ali alice alison amanda amber amelia amina amir amy ana andrea andrew angela anita ann anna anne annette anthony antonio arthur asha asif ayesha barbara ben benjamin bernard bernadette bertha betty bill bob brenda brian bridget bruce callum carl carla carlos carol caroline catherine cathy charles charlie charlotte cheryl chloe chris christina christine christopher claire clare clive colin connor craig cynthia daisy dan daniel danielle daphne darren dave david dawn dean deborah debbie denise dennis derek diana diane donald donna doreen dorothy doris douglas duncan dylan edith edna edward eileen elaine eleanor elizabeth ella ellen elsie emily emma eric erica ernest esther ethan eva evelyn faith fatima fiona frances francis frank fred freda gail gareth garry gary gavin gemma geoff geoffrey george gerald gillian gladys glenn gloria gordon grace graham grant greg gwen hamza hannah harold harriet harry hassan hazel heather helen henry hilda holly howard hugh hussein ian ibrahim imran ines irene iris isaac isabel isabella ivan ivy jack jackie jacob jacqueline jade jake james jamie jan jane janet janice jason jasmine jay jean jeff jeffrey jennifer jenny jeremy jerry jess jessica jill jim jo joan joanna joanne joe joel john jonathan jordan jose joseph josephine josh joshua joy joyce juan judith judy julia julian julie june justin karen karl kate katherine kathleen kathryn katie keith ken kenneth kerry kevin khalid kim kirsty kofi kwame kyle laura lauren laurence layla leanne len leo leon leonard lesley leslie lewis liam lily linda lisa liz lola lorna lorraine louise lucas lucy luke lynn lynne mabel malcolm mandy marc marcus margaret maria marie marilyn marion mark marlene martin martyn mary maryam matt matthew maureen maurice max maxine megan melanie melissa michael michelle miguel mike mildred mo mohamed mohammad mohammed moira molly mona monica muhammad muriel nadia nancy naomi natalie natasha nathan neil nicholas nick nicola nicole nigel nina noah nora norma norman oliver olive olivia omar oscar owen pam pamela pat patricia patrick paul paula pauline pedro peggy penny percy pete peter phil philip phillip phyllis polly priya rachel rahul raj ralph ravi ray raymond rebecca reg rhys richard rita rob robert robin roger ron ronald rosa rose rosemary rosie roy ruby russell ruth ryan sadie sally sam samantha samuel sandra sanjay sara sarah scott sean sebastian shane shannon sharon sheila shaun sheena sidney simon sonia sophie stacey stella stephanie stephen steve steven stuart sue sunita susan susie suzanne sylvia tanya tara ted teresa terence terry theo theresa thomas tim timothy tina toby tom tommy tony tracey tracy trevor valerie vera veronica vicky victor victoria vincent viola violet vivian wayne wendy will william winifred yasmin yusuf yvonne zara zoe').split(' '));

// ---------- small pieces ----------
const JOB_RES: [JobType, RegExp][] = [
  ['repair', /\b(repairs?|breakdown|fault|no (?:heat(?:ing)?|hot water)(?:\s*(?:\/|&|and|or)\s*(?:heat(?:ing)?|hot water))?|leak)\b/i],
  ['service', /\b(service|services|servicing|annual service)\b/i],
  ['lgsr', /\b(lgsrs?|cp12s?|gas safety( check| record| cert(ificate)?| inspection)?|landlord('?s)? (gas )?(check|cert(ificate)?)|(annual )?gas checks?|gsr)\b/i],
];
/** "Repair", "LGSR", "service" anywhere on the line → its job type, or null if it doesn't say. */
export function jobTypeOf(text: string): JobType | null {
  const t = text.replace(serviceRoad, ' ');
  for (const [type, re] of JOB_RES) if (re.test(t)) return type;
  return null;
}
const serviceRoad = /\bservice (?=road\b|rd\b|street\b|lane\b)/gi;
const stripJobType = (s: string) => JOB_RES.reduce((t, [, re]) => t.replace(new RegExp(`(?:\\b(?:annual|boiler|gas)\\s+)?(?:${re.source})(?!\\s+(?:road|rd|street|lane)\\b)`, 'gi'), ','), s);

/** UK phone numbers: never kept (contract lists are addresses, not the tenant's details). */
const PHONE_RE = /(?:(?:\+|\b00)44[\s-]*(?:\(0\)|0)?[\s-]*|\(0|\b0)(?:\d[\s()-]*){8,10}(?!\d)|\b7\d{3}[\s-]?\d{3}[\s-]?\d{3}\b/g;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const URL_RE = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RE = new RegExp(`\\b\\d{1,2}[/.-]\\d{1,2}[/.-](?:20)?\\d{2}\\b|\\b20\\d{2}-\\d{2}-\\d{2}\\b|\\b(?:(?:mon|tues?|wed(?:nes)?|thur?s?|fri|sat(?:ur)?|sun)(?:day)?,?\\s+)?\\d{1,2}(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MONTH}\\b(?!\\s+(?:${STREET}|${BUILDING})\\b)(?:,?\\s+20\\d{2})?`, 'gi');

const PC_RE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*([\dO][A-Z]{2})\b/gi;
/** Every full postcode in the text ("sw17 oaa" and "SW170AA" too), with the text rewritten to the usual spelling. */
function postcodes(text: string): { text: string; found: string[] } {
  const found: string[] = [];
  const spaced = text.replace(/\b([A-Z]{1,2}) (\d[A-Z\d]? \d[A-Z]{2})\b/g, (m, a, b) => (isFullPostcode(`${a}${b}`) && extractPostcode(`${a}${b}`) === `${a}${b}` ? `${a}${b}` : m));
  const out = spaced.replace(PC_RE, (m, a: string, b: string) => {
    const pc = `${a} ${b.replace(/^O/i, '0')}`.toUpperCase();
    if (!isFullPostcode(pc) || extractPostcode(pc) !== pc) return m;
    if (!found.includes(pc)) found.push(pc);
    return pc;
  });
  return { text: out, found };
}
/** Just the first half ("SW17"), at the end of a piece of the address – not "Flat B1". */
function halfPostcode(address: string): string | null {
  for (const part of address.split(',').reverse()) {
    const m = part.trim().match(/(?:^|\s)([A-Z]{1,2}\d[A-Z\d]?)$/i);
    if (m && !unitStart.test(part.trim()) && extractPostcode(m[1]) === m[1].toUpperCase()) return m[1].toUpperCase();
  }
  return null;
}

// ---------- AM / PM ----------
const SAFE_NEXT = `am|pm|slot|window|appt|appointment|only|please|repairs?|service|lgsr|cp12|gas|boiler|tenant|tel|job|ref|${TITLES}`;
const STREET_AHEAD = `(?!,?\\s+(?:[a-z'’.]+\\s+){1,4}(?:${STREET}|${BUILDING})\\b)`;
const T = '(\\d{1,2})(?:[:.]?([0-5]\\d))?\\s*([ap]\\.?m\\b\\.?)?';
const RANGE_RE = new RegExp(`(?<![\\w/:.-]|\\b(?:flat|unit|no|block|room)\\.?\\s)(?:between\\s+|from\\s+)?${T}\\s*(?:-|to|and|until|till)\\s*${T}(?![\\w/:]|-\\d)${STREET_AHEAD}`, 'gi');
const TIME_RE = /(?<![\w/:.-])(?:(at|by|before|after|from|around|approx|eta|@)\s*)?(\d{1,2})(?:[:.]([0-5]\d))?\s*([ap]\.?m\b\.?)|(?<![\w/:.-])(?:(at|by|before|after|from|around|approx|eta|@)\s*)?(\d{1,2}):([0-5]\d)(?::\d\d)?(?![\d:])|\b(before|after|by)\s+(\d{1,2})\b(?!\s*[a-z:/-])/gi;
const minutesOf = (h: string, m?: string, ap?: string) => {
  let n = Number(h);
  if (ap && /^p/i.test(ap) && n < 12) n += 12;
  else if (ap && /^a/i.test(ap) && n === 12) n = 0;
  else if (!ap && n >= 1 && n <= 6) n += 12;
  return n * 60 + Number(m ?? 0);
};
const SLOT_TAIL = '(?:\\s+(?:slot|window|appt|appointment|call|visit|only)\\b)?';
const NOT_STREET = `(?!\\s+(?:${STREET}|${BUILDING})\\b)`;
const ANY_WORDS = new RegExp(`\\b(?:all[ -]?day|am\\s*(?:/|or)\\s*pm)\\b${SLOT_TAIL}`, 'gi');
const ANY_TIME = /\bany ?time\b/gi;
const AM_WORDS = new RegExp(`(?<![\\w'’])(?:ams?|a\\.m\\.?|mornings?|first (?:thing|call|job))(?![\\w'’])${NOT_STREET}${SLOT_TAIL}`, 'gi');
const PM_WORDS = new RegExp(`(?<![\\w'’])(?:pms?|p\\.m\\.?|afternoons?|evenings?|last (?:call|job))(?![\\w'’])${NOT_STREET}${SLOT_TAIL}`, 'gi');

/** Takes AM / PM / "9-1" / "10:30" / "between 1 and 6" out of a line and says which it was. */
export function takeSlot(text: string): { slot: Slot | null; both: boolean; rest: string } {
  const seen: Slot[] = [];
  let s = text.replace(RANGE_RE, (m, h1, m1, a1, h2, m2, a2, at: number, all: string) => {
    if (Number(h1) > 23 || Number(h2) > 23) return m;
    const bare = !m1 && !a1 && !m2 && !a2;
    const next = all.slice(at + m.length).match(/^\s+([a-z'’]+)/i);
    // "8-12 Kingsway" is a house number; "9-1" can't be (house numbers go up).
    if (bare && Number(h2) > Number(h1) && ((next && !new RegExp(`^(?:${SAFE_NEXT})$`, 'i').test(next[1])) || !((Number(h1) >= 7 && Number(h2) <= 18) || (Number(h1) <= 6 && Number(h2) <= 8 && Number(h1) >= 1)))) return m;
    const pmBoth = !a1 && a2 && /^p/i.test(a2) && Number(h1) < Number(h2) && Number(h1) < 7 ? a2 : a1;
    const from = minutesOf(h1, m1, pmBoth), to = minutesOf(h2, m2, a2);
    if (to <= from) return m;
    seen.push(from >= 12 * 60 ? 'pm' : to >= 16 * 60 ? 'any' : 'am');
    return ',';
  });
  s = s.replace(ANY_WORDS, () => { seen.push('any'); return ','; });
  if (new RegExp(ANY_TIME.source, 'i').test(s)) seen.push('any');
  s = s.replace(TIME_RE, (m, w1, h1, m1, ap, w2, h2, m2, w3, h3) => {
    const h = h1 ?? h2 ?? h3;
    if (Number(h) > 23) return m;
    const t = minutesOf(h, m1 ?? m2, ap), w = String(w1 ?? w2 ?? w3 ?? '').toLowerCase();
    seen.push(w === 'before' && t > 13 * 60 ? 'any' : w === 'after' && t >= 12 * 60 ? 'pm' : t < 13 * 60 ? 'am' : 'pm');
    return ',';
  });
  s = s.replace(AM_WORDS, () => { seen.push('am'); return ','; }).replace(PM_WORDS, () => { seen.push('pm'); return ','; });
  const am = seen.includes('am'), pm = seen.includes('pm');
  return { slot: am && pm ? 'any' : am ? 'am' : pm ? 'pm' : seen.length ? 'any' : null, both: am && pm, rest: s };
}

// ---------- job numbers ----------
const REF = '[A-Z]{1,4}[-/]?\\d{3,}(?:[-/]?(?:\\d+|[A-Z]{1,2}(?![A-Z])))*|[A-Z]{2,4} \\d{4,}|\\d{4,}(?:[-/]?(?:\\d+|[A-Z]{1,2}(?![A-Z])))*';
const REF_LABEL = new RegExp(`\\b(?:(?:job|works?|work)\\s*(?:order|sheet)?|order|ref(?:erence)?|wo|uprn|ticket|case|call)\\s*(?:no|num(?:ber)?|ref|id)?\\s*[.:#-]*\\s*(${REF}|\\d{1,3}(?=\\s*(?:$|[,\\n])))`, 'i');
const refAtStart = new RegExp(`^\\s*#?(${REF})(?=$|[\\s,;:|./-])[A-Z/-]*\\s*([,;:|-]*)\\s*`, 'i');
const refAnywhere = new RegExp(`(?<![\\w/-])([A-Z]{1,4}[-/]?\\d{4,}(?:[-/]?(?:\\d+|[A-Z]{1,2}(?![A-Z])))*)(?![\\w])|(?:^|,)\\s*(\\d{5,})\\s*(?=,|$)`, 'i');
const notPostcode = (r: string) => !postcodes(r).found.length;

/** Only something shaped like a job number is kept as one, so a name or phone in that column never is. */
export function cleanRef(raw: string | null | undefined): string | null {
  const s = String(raw ?? '').replace(PHONE_RE, ' ').replace(EMAIL_RE, ' ').trim();
  const m = s.match(/^#?((?=[A-Z\d/ -]*\d)[A-Z]{0,5}[-/ ]?\d+(?:[-/]?(?:\d+|[A-Z]{1,2}(?![A-Z])))*)(?![A-Z\d])/i) ?? s.match(new RegExp(`(?<![\\w/-])(${REF})(?![\\w])`, 'i'));
  return m && notPostcode(m[1]) ? m[1].slice(0, 40) : null;
}

function takeRef(line: string): { ref: string | null; first: boolean; rest: string } {
  const lab = line.match(REF_LABEL);
  if (lab && notPostcode(lab[1])) return { ref: lab[1], first: lab.index! < 3, rest: `${line.slice(0, lab.index)}, ${line.slice(lab.index! + lab[0].length)}` };
  const m = line.match(refAtStart);
  if (m && notPostcode(m[1])) {
    const rest = line.slice(m[0].length);
    // "1234 Example Road" is a house number; "40211 12 Example Road" and "1234, …" start with a job number.
    const house = /^\d{4}[A-Z]?$/i.test(m[1]) && !m[2] && /^[a-z]/i.test(rest) && !/\d/.test(postcodes(rest).text.replace(PC_RE, ''));
    if (!house) return { ref: m[1], first: true, rest };
  }
  const any = line.match(refAnywhere);
  if (any && notPostcode(any[1] ?? any[2])) return { ref: any[1] ?? any[2], first: false, rest: `${line.slice(0, any.index)}, ${line.slice(any.index! + any[0].length)}` };
  return { ref: null, first: false, rest: line };
}

// ---------- the address, with names and phones left out ----------
const lettersOnly = (s: string) => /^[a-zÀ-ɏ'’.\s&-]+$/i.test(s) && /[a-z]/i.test(s);
const evidence = (s: string) => numberStart.test(s) || streetWord.test(s) || buildingWord.test(s) || unitStart.test(s) || new RegExp(`^${HOUSE_NO}$`, 'i').test(s) || /^the\s/i.test(s);
const knownName = (s: string) => {
  const w = s.toLowerCase().replace(/[.]/g, '').split(/\s+/);
  return FIRST_NAMES.has(w[0]) || (/^[a-z]$/.test(w[0]) && w.length > 1 && w[1].length > 2) || (w.length > 1 && FIRST_NAMES.has(w[w.length - 1]));
};
/** Two or three plain words that aren't obviously a place. */
const nameLike = (s: string) => lettersOnly(s) && !/^[A-Z].*\s[a-z]+.*\s[a-z]+/.test(s.trim()) && s.trim().length > 2 && s.trim().split(/\s+/).length <= 4 && !/^(?:cancel+ed|all|both|each|done|new|tbc|asap|confirmed|booked|only|first|last|and|with|then|urgent)\b/i.test(s.trim()) && !placeWord.test(s) && !NOTE.test(s);

/** "Mrs Jane Sample 12 Example Road" → "12 Example Road". "Dr Johnson House" and "Example Dr" are left alone. */
function stripTitled(seg: string): { seg: string; removed: boolean; unsure: boolean } {
  let removed = false, unsure = false;
  const NAME = `(?:(?!(?:${BUILDING}|the)\\b)[a-zÀ-ɏ][a-zÀ-ɏ'’.-]*\\s*)`;
  const cut = (whole: string, words: string) => {
    const w = words.trim().split(/\s+/).filter(Boolean);
    const k = w.findIndex((x) => new RegExp(`^(?:${STREET}|${BUILDING})\\.?$`, 'i').test(x));
    return { w, k, whole };
  };
  let s = seg.replace(new RegExp(`(?<![\\w'’])(?:(?:${TITLES}|dr)\\.?\\s*(?:&|and|/|\\+)\\s*)?(?:${TITLES})\\.?(?![\\w'’])\\s*((?:[a-zÀ-ɏ&][a-zÀ-ɏ'’.-]*\\s*){0,8})`, 'gi'), (m, words: string) => {
    removed = true;
    const { w, k } = cut(m, words);
    if (k <= 0) return k === 0 ? ` ${w.join(' ')} ` : ' ';
    unsure = true; // "Mrs Jane Sample Rose Cottage": keep the word before "Cottage"
    return ` ${w.slice(new RegExp(`^(?:${UNIT_WORDS})$`, 'i').test(w[k]) ? k : k - 1).join(' ')} `;
  });
  // "Dr", "Sir", "Lady" … only at the start of a piece ("12 Example Dr" is a drive), and not when it names a building.
  s = s.replace(new RegExp(`^\\s*(?:${HONOURS})\\.?\\s+(${NAME}{1,5})`, 'i'), (m, words: string, at: number, all: string) => {
    const w = `${words} ${all.slice(at + m.length).match(/^[a-z]+/i)?.[0] ?? ''}`.trim().split(/\s+/);
    const k = w.findIndex((x) => new RegExp(`^(?:${STREET}|${BUILDING})\\.?$`, 'i').test(x));
    if (k > 0 && k <= 2 && !new RegExp(`^(?:${UNIT_WORDS})$`, 'i').test(w[k])) return m;
    removed = true;
    if (k > 2) { unsure = true; return ` ${words.trim().split(/\s+/).slice(k - 1).join(' ')} `; }
    return ' ';
  });
  return { seg: s.trim(), removed, unsure };
}
const UNIT_WORDS = 'flats?|unit|apt|apartment|room|studio|shop|plot|maisonette|block|basement|floor|rear';

const LABEL_NAME = new RegExp(`(?<![\\w'’])(?:(?:${LABELS})(?:['’]s)?(?:\\s+(?:name|details|contact|is))?\\s*(?::|-|=)|(?:tenants?|occupiers?|residents?|c/o|attn|fao)(?=\\s+[A-Z])(?!\\s+(?:[a-z'’]+\\s+){0,2}(?:${STREET}|${BUILDING})\\b)|(?:call|ring|text|contact|ask for|speak to|see|phone)(?=\\s+[a-z]))\\s*([^,\\n\\d]*?)(?=,|\\n|\\d|$|\\b(?:address|flat|unit|property|postcode|job|ref|tel|phone|mobile|mob)\\b)`, 'gi');
const LABEL_KEEP = /(?<![\w'’])(?:(?:property |site |full )?address|property|site|location|postcode|post code|street|town|area|(?:job |work )?type|work|time|slot|window|appointment|appt|date|job|ref|task|description)\s*(?:no\.?|number)?\s*[:=]\s*/gi;
const LABEL_PHONE = /(?<![\w'’])(?:tel(?:ephone)?|phone|mobile|mob|contact|landline|home|work|cell|t|m|h|email|e-mail)\s*(?:no|number)?\.?\s*[:.\-]*\s*(?=,|\n|$)/gi;
const LABEL_NOTE = /(?<![\w'’])(?:notes?|access|comments?|info|instructions?|details)\s*[:=][^\n]*/gi;

/** "12 Example Road" + the words after it. Only where the street has clearly ended: "12 Park Dr Balham" is left whole. */
const AFTER_STREET = /^(.*[a-z'’.]\s+(?:road|rd|street|st|lane|ln|avenue|ave|close|crescent|drive|(?<!\b(?:road|rd|street|st|lane|ln|avenue|ave|close|crescent|drive|terrace|way|court|house|place|square|mews)\s)dr|terrace|gardens|grove|way|court|house|place|square|mews)|.*\d\s+(?:broadway|kingsway))\s+([a-zÀ-ɏ][a-zÀ-ɏ'’. -]*?)\s*$/i;

interface Cleaned { address: string; postcode: string | null; pcs: string[]; name: 'no' | 'sure' | 'maybe' }

/**
 * An address (commas or new lines between its pieces) with everything that isn't the address left out: names,
 * phones, emails, dates, notes. `common` holds pieces seen on several jobs – "Balham" is a place, not a person.
 */
function cleanAddress(raw: string, common: ReadonlySet<string> = new Set()): Cleaned {
  let name: Cleaned['name'] = 'no';
  const seen = (v: 'sure' | 'maybe') => { if (name !== 'maybe') name = v; };
  const pc = postcodes(raw.replace(/["“”]/g, ' ').replace(EMAIL_RE, ',').replace(URL_RE, ',').replace(LABEL_NOTE, ',').replace(PHONE_RE, ',').replace(DATE_RE, ','));
  const s = pc.text
    .replace(/[()[\]]/g, ',')
    .replace(LABEL_NAME, (m, who: string) => { if (who.trim()) seen('sure'); return ','; })
    .replace(LABEL_KEEP, ',').replace(LABEL_PHONE, ',')
    .replace(/(?<!\d)\s+[-/+&]\s+(?=\S)|\s+[-/]\s+(?!\d)/g, (m, at: number, all: string) => (/[&+]/.test(m) && /[a-z]$/i.test(all.slice(0, at)) ? m : ','));
  const last = pc.found[0] ?? null;
  const segs: { t: string; pc: boolean; glue: boolean }[] = [];
  for (const piece of s.split(/[,;|\t\n]/)) {
    // Words after the postcode on the same piece are a new piece ("SW17 0AA Jane Sample").
    const at = last ? piece.indexOf(last) : -1;
    const parts: { p: string; glue: boolean }[] = [];
    // … and so are words after the street ("12 Example Road Jane Sample SW17 0AA"), glued back on if they're a place.
    const add = (words: string, pcToo: string) => {
      const m = words.match(AFTER_STREET);
      if (m && !evidenceIn(m[2]) && !/^(?:north|south|east|west|upper|lower)\b/i.test(m[2])) parts.push({ p: m[1], glue: false }, { p: m[2] + pcToo, glue: true });
      else parts.push({ p: words + pcToo, glue: false });
    };
    if (at >= 0) { add(piece.slice(0, at), ` ${last}`); add(piece.slice(at + last!.length), ''); } else add(piece, '');
    for (const { p, glue } of parts) {
      const hasPc = !!last && p.includes(last);
      const r = stripTitled(hasPc ? p.replace(last!, ' ') : p);
      if (r.removed) seen(r.unsure ? 'maybe' : 'sure');
      const t = r.seg.replace(/\s{2,}/g, ' ').replace(/^[\s.:;=/&+*#-]+|[\s:;=/&+*#-]+$/g, '').replace(/\s*\b(?:please|pls|thanks|thank you|cheers|only)\b[.!]*$/i, '').trim();
      if (t || hasPc) segs.push({ t, pc: hasPc, glue });
    }
  }
  const first = segs.findIndex((x) => x.t && evidenceIn(x.t));
  const pcAt = segs.findIndex((x) => x.pc);
  const beforePc = first >= 0 && (pcAt < 0 || first <= pcAt);
  let out = '';
  segs.forEach((x, i) => {
    let t = x.t;
    if (/^[\d\s-]+$/.test(t) && t.replace(/\D/g, '').length > 4) t = ''; // a stray number: part of a phone, or an old ref
    if (/^[a-z]{5,}\d+$/i.test(t)) t = '';
    if (t && !evidenceIn(t)) {
      const usual = common.has(t.toLowerCase());
      if (pcAt >= 0 && i > pcAt) { if (nameLike(t) && !usual && !/^any ?time$/i.test(t)) seen(knownName(t) ? 'sure' : 'maybe'); if (!/^any ?time$/i.test(t)) t = ''; }
      else if (!lettersOnly(t)) { if (i < first && !/^\d+[a-z]?$/i.test(t)) t = ''; }
      else if (first >= 0 && i < first) { seen(knownName(t) ? 'sure' : 'maybe'); t = ''; }
      else if (NOTE.test(t)) t = '';
      else if (nameLike(t) && !usual) {
        const one = !/\s/.test(t);
        if (one ? FIRST_NAMES.has(t.toLowerCase()) : knownName(t)) { seen('sure'); t = ''; }
        // Nothing before it says it's a street, so with no other address ("Hillcrest, SW17 0AA") one word may be the house.
        else if (one ? !TOWN.test(t) && first >= 0 : true) { seen('maybe'); t = ''; }
      }
    } else if (t && pcAt >= 0 && i > pcAt && beforePc) t = '';
    else if (t) {
      // "Jane Sample 12 Example Road", "Jane Sample Flat 3 …": the words before the number are a name (or a town).
      const m = t.match(new RegExp(`^([^\\d]+?)\\s+(?=(?:${UNIT_WORDS})\\b|\\d)`, 'i'));
      if (m && !evidence(m[1]) && lettersOnly(m[1]) && !/\b(?:no|number|house|above|behind|next to|opposite|r\/o|of)\.?$/i.test(m[1])) { seen(knownName(m[1]) ? 'sure' : 'maybe'); t = t.slice(m[0].length); }
      t = t.replace(/(\d.*[a-z].*?)\s+(?:key ?safe|keys? (?:with|at|in)|gate code|door code|code|access|parking|buzzer|beware)\b.*$/i, '$1');
      // "Jane Sample Rose Cottage": a name run into a house name. Keep the word next to "Cottage".
      const named = t.match(new RegExp(`^((?:[a-zÀ-ɏ'’.-]+\\s+){2,3})([a-z'’-]+\\s+(?:${BUILDING})\\b.*)$`, 'i'));
      if (named && !evidenceIn(named[1]) && !placeWord.test(named[1]) && !new RegExp(`^(?:${HONOURS}|st)\\b`, 'i').test(named[1])) { seen(knownName(named[1].trim()) ? 'sure' : 'maybe'); t = named[2]; }
    }
    // Keep "London SW12 0EN" together as it was written.
    const joined = [t, x.pc ? last : ''].filter(Boolean).join(' ');
    if (joined) out += (out ? (x.glue ? ' ' : ', ') : '') + joined;
  });
  const address = out.replace(/\s{2,}/g, ' ').replace(/^[,\s]+|[,\s]+$/g, '');
  return { address: address.slice(0, 200), postcode: last ?? halfPostcode(address), pcs: pc.found, name };
}
/** Does this piece hold a street, building or house number (perhaps after a name)? */
const evidenceIn = (t: string) => evidence(t) || new RegExp(`(?:^|\\s)${HOUSE_NO}\\s+(?!(?:${COUNT})\\b)[a-z'’]{2,}`, 'i').test(t) && !NOTE.test(t);

// ---------- lines ----------
interface Line { text: string; gap: boolean; numbered: boolean; message: boolean }
const TIMESTAMP = /^\s*\[?\s*\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?\s*(?:\]|-)\s*(?:~\s*)?(?:([^:\n]{1,40}):\s)?|^\s*\[\s*\d{1,2}:\d{2}(?:\s*[ap]m)?,?\s*\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\s*\]\s*(?:([^:\n]{1,40}):\s)?/i;
const HEADERS = /^(?:from|to|cc|bcc|sent|subject|date|reply-to)\s*:|^on .{5,80} wrote:$|^-+\s*(?:original|forwarded) message|^sent from my |^(?:<media omitted>|image omitted|this message was deleted|messages and calls are end-to-end)/i;
const GREETING = /^(?:good\s+(?:morning|afternoon|evening)|hi+|hello|hey|hiya|alright|dear)\b(?:\s+(?!jobs?\b)[a-z]+(?=\s*(?:[,!.:-]|$)))?\s*[,!.:-]*\s*|^(?:morning|afternoon|evening)\s+(?!jobs?\b|calls?\b|appointments?\b|appts?\b|slots?\b|visits?\b|list\b|session\b|run\b|am\b|pm\b)[a-z]+(?=\s*(?:[,!]|$))\s*[,!]*\s*/i;
const SIGNOFF = /^(?:many\s+|kind\s+|best\s+|warm\s+)?(?:thanks|thank you|thankyou|thx|cheers|regards|wishes|ta|best|yours (?:sincerely|faithfully))\b/i;

function toLines(text: string): Line[] {
  const out: Line[] = [];
  let gap = true, waiting = false;
  const raw = text.normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '').replace(/\u00A0|\u202F/g, ' ').replace(/[‐‑‒–—−]/g, '-')
    .replace(/(\d)\uFE0F?\u20E3/g, '$1) ').replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, ' ');
  for (const l of raw.split('\n')) {
    let t = l.slice(0, MAX_LINE).replace(/^\s*(?:>\s*)+/, '');
    const message = TIMESTAMP.test(t);
    if (message) t = t.replace(TIMESTAMP, '');
    t = t.replace(/(^|\s)[*_~]+(?=\S)/g, '$1').replace(/[*_~]+(?=\s|$|[,.:;])/g, '').trim();
    if (!t || /^[\s=_*~#.-]+$/.test(t)) { gap = true; if (!message) continue; }
    if (!t) continue;
    // A number on its own line ("Job 1", "2)") starts the job below it.
    if (/^(?:(?:job|stop|call|visit|property)\s*(?:no\.?\s*)?#?\d{1,2}\s*[.):-]?|\(?\d{1,2}[.)])$/i.test(t)) { waiting = true; continue; }
    const bullet = /^(?:[-•·▪●►‣◦o>]|->)\s+/;
    const num = /^(?:\(?\d{1,2}[.)]|(?:job|stop|call|visit|property|#)\s*#?\d{1,2}\s*[.):-])\s*(?=\S)(?!\d{2}\b\s*(?:am|pm)?\s*$)/i;
    let numbered = num.test(t) && !/^\d{1,2}\.\d{2}/.test(t);
    t = numbered ? t.replace(num, '') : t.replace(bullet, '');
    t = t.replace(/^[=#-]+\s*|\s*[=#-]+$/g, '');
    if (!t) continue;
    if (waiting) numbered = true;
    waiting = false;
    out.push({ text: t, gap: gap || message, numbered, message });
    gap = false;
  }
  // "1 - 12 Example Road", "2: …", "3 14 Example Road": numbering only if it counts 1, 2, 3 …
  const loose = /^(\d{1,2})(?:\s*[-:]\s+|\s+(?=\d+[a-z]?\s+[a-z]|flat\b|unit\b|[A-Z]{1,4}\d{4,}))/i;
  const counted = out.filter((l) => !l.numbered && loose.test(l.text));
  if (counted.length > 1 && counted.every((l, i) => Number(l.text.match(loose)![1]) === i + 1)) for (const l of counted) { l.text = l.text.replace(loose, ''); l.numbered = true; }
  return out;
}

/** Several jobs run together on one line ("12 A Road SW17 0AA AM 14 B Road SW17 0AB PM") → one line each. */
function splitRunOn(l: Line): Line[] {
  const { text, found } = postcodes(l.text);
  if (found.length < 2) return [l];
  const slotFirst = !!takeSlot(text).slot && !takeSlot(text.split(/[\s,]+/).slice(0, 1).join(' ')).rest.replace(/[,\s]/g, '');
  const parts: string[] = [];
  let rest = text;
  for (let i = 0; i < found.length - 1; i++) {
    const end = rest.indexOf(found[i]) + found[i].length;
    if (end < found[i].length) return [l];
    const between = rest.slice(end, rest.indexOf(found[i + 1], end));
    const start = between.search(new RegExp(`(?:(?<![\\w/-])(?:${slotFirst ? '(?:am|pm)\\b|' : ''}(?:job\\s*|ref\\s*)?[A-Z]{1,4}[-/]?\\d{4,}|(?:${UNIT_WORDS})\\s*\\w+[, ]|(?:${TITLES})\\b|\\d{1,4}[a-z]?(?:-\\d+[a-z]?)?,?\\s+(?!(?:${COUNT})\\b|-|to\\b)[a-z]{2}))`, 'i'));
    if (start < 0) return [l];
    parts.push(rest.slice(0, end + start));
    rest = rest.slice(end + start);
  }
  parts.push(rest);
  // "AM - 12 A Road SW17 0AA, 14 B Road SW17 0AB": the AM at the front is for all of them.
  const lead1 = slotFirst && parts.slice(1).every((p) => !takeSlot(p).slot) ? `${takeSlot(parts[0]).slot === 'pm' ? 'PM' : 'AM'} ` : '';
  return parts.map((t, i) => ({ text: (i ? lead1 : '') + t.replace(/^[\s,;/&+-]+|[\s,;/&+-]+$/g, ''), gap: i ? false : l.gap, numbered: i ? true : l.numbered, message: false }));
}

const HEADING_WORDS = new RegExp(`\\b(?:jobs?|calls?|appointments?|appts?|visits?|slots?|window|list|only|session|run|for|the|here|are|your|these|x|today|tomorrow|gas|checks?|(?:mon|tues|wednes|thurs|fri|satur|sun)day|addresses|properties|\\d{1,2})\\b`, 'gi');
type Section = { slot: Slot | null; jobType: JobType | null };
/** "AM", "Morning jobs:", "PM (1-6) x 6", "Repairs:" → a heading; `bare` when it's only the AM/PM or type itself. */
function headingOf(text: string): (Section & { bare: boolean }) | null {
  if (postcodes(text).found.length || /^\s*(?:slot|time|window|appointment|appt|(?:job |work )?type|work|task)\s*[:=-]/i.test(text)) return null;
  const t = text.replace(DATE_RE, ' ');
  const s = takeSlot(t);
  const jobType = jobTypeOf(s.rest);
  if (!s.slot && !jobType) return null;
  const left = stripJobType(s.rest).replace(/[,:;()[\]!.&+/-]/g, ' ').trim();
  if (left.replace(HEADING_WORDS, ' ').trim()) return null;
  return { slot: s.slot, jobType, bare: !left && !/:\s*$/.test(text) };
}

interface Features { pcs: string[]; ref: string | null; refFirst: boolean; slot: Slot | null; both: boolean; jobType: JobType | null; rest: string; strong: boolean; streety: boolean; unitOnly: boolean; whole: boolean; barePc: boolean; empty: boolean }
function featuresOf(text: string): Features {
  const noDates = text.replace(EMAIL_RE, ',').replace(URL_RE, ',').replace(PHONE_RE, ',').replace(DATE_RE, ',');
  const pc = postcodes(noDates);
  const r = takeRef(pc.text);
  const jobType = jobTypeOf(r.rest);
  const sl = takeSlot(r.rest);
  const rest = stripJobType(sl.rest).replace(/(?:,\s*)+/g, ', ').replace(/^[\s,;:|/-]+|[\s,;:|/-]+$/g, '');
  const c = cleanAddress(rest).address;
  const body = pc.found.reduce((t, p) => t.replaceAll(p, ''), c).replace(/^[,\s]+|[,\s]+$/g, '');
  const pieces = body.split(/,\s*/);
  const note = NOTE.test(body) && !streetWord.test(body);
  const street = streetWord.test(body) || new RegExp(`^${HOUSE_NO},?\\s`, 'i').test(body);
  const unitOnly = unitStart.test(body) && !pieces.slice(1).some((p) => numberStart.test(p)) && !(streetWord.test(body) && /\d.*\d/.test(body));
  return {
    pcs: pc.found, ref: r.ref, refFirst: r.first, slot: sl.slot, both: sl.both, jobType, rest,
    strong: !note && !unitOnly && pieces.some((p) => numberStart.test(p)) && street,
    streety: !note && (streetWord.test(body) || buildingWord.test(body) || unitStart.test(body)),
    unitOnly, whole: !note && namedBuilding.test(body) && streetWord.test(body), barePc: pc.found.length > 0 && !body, empty: !body && !pc.found.length,
  };
}

interface Draft { ref: string | null; slot: Slot | null; both: boolean; saidAny: boolean; jobType: JobType | null; parts: string[]; pcs: string[]; strong: boolean; building: boolean; inlineSlot: boolean; after: boolean; cancelled: boolean }
const draft = (after: boolean): Draft => ({ ref: null, slot: null, both: false, saidAny: false, jobType: null, parts: [], pcs: [], strong: false, building: false, inlineSlot: false, after, cancelled: false });

const CANCELLED = /\b(?:cancel+ed|cancel|do not attend|don'?t attend|no longer (?:needed|required))\b/i;
function readLines(text: string): { drafts: Draft[]; skipped: string[]; names: number } {
  const lines = toLines(text).flatMap(splitRunOn).filter((l) => !HEADERS.test(l.text));
  const skipped: string[] = [];
  let names = 0;
  const skip = (t: string) => {
    const s = t.replace(PHONE_RE, ' ').replace(/^(?:tel|phone|mobile|mob|contact)\b[\s:.]*/i, '').trim();
    if (!/[a-z]/i.test(s)) return;
    if (new RegExp(`(?<![\\w'’])(?:${TITLES})\\b|^(?:${LABELS}|call|ring)\\b`, 'i').test(s) || (nameLike(s) && !GREETING.test(s) && !SIGNOFF.test(s))) names++;
    else skipped.push(s.slice(0, 120));
  };

  // What each line is, before deciding where one job stops and the next starts.
  const items = lines.map((l, i) => {
    let t = l.text;
    const signoff = SIGNOFF.test(t);
    const greet = !headingOf(t) && GREETING.test(t);
    if (greet) t = t.replace(GREETING, '');
    const h = signoff ? null : headingOf(t);
    return { ...l, t, original: l.text, greet, signoff, h, f: featuresOf(t), i };
  });
  const isAddr = (f: Features) => f.pcs.length > 0 || f.strong || f.streety;
  const firstAddr = items.findIndex((x) => !x.h && isAddr(x.f));
  const bareSlots = items.filter((x) => x.h?.bare && x.h.slot);
  const jobsRoughly = Math.max(1, new Set(items.flatMap((x) => x.f.pcs)).size || items.filter((x) => x.f.strong).length);
  const slotsLead = bareSlots.length > 0 && bareSlots[0].i < firstAddr;
  // "Morning" on its own at the top is hello, unless there's an afternoon heading to go with it.
  if (items[0]?.h && /^mornings?[\s!.,]*$/i.test(items[0].original) && !items.some((x) => x.i > 0 && x.h?.slot === 'pm')) { items[0].h = null; items[0].greet = true; items[0].t = ''; }
  // Job numbers come first in each job, unless the first address comes before the first number.
  const firstRef = items.findIndex((x) => x.f.ref);
  const refsLead = firstRef >= 0 && (firstRef <= firstAddr || items[firstRef].f.refFirst && firstRef === firstAddr);
  const signAt = items.findIndex((x, i) => x.signoff && i > firstAddr && firstAddr >= 0);
  const signed = signAt >= 0 && items.slice(signAt + 1).filter((x) => isAddr(x.f)).length <= 2 && !items.slice(signAt + 1).some((x) => x.message);

  const drafts: Draft[] = [];
  let section: Section = { slot: null, jobType: null };
  let cur: Draft | null = null;
  let gap = false;
  const close = () => { if (cur && (cur.pcs.length || cur.parts.length)) drafts.push(cur); cur = null; };
  const open = (after: boolean) => { close(); cur = draft(after); cur.slot = section.slot; cur.jobType = section.jobType; };
  const has = (d: Draft | null): d is Draft => !!d && (d.pcs.length > 0 || d.strong || d.building);

  for (const it of items) {
    const { f, t } = it;
    gap = gap || it.gap;
    const after: boolean = signed && it.i > signAt;
    if (it.signoff && !isAddr(f)) { skip(it.original); continue; }
    if (it.h) {
      const prev = cur as Draft | null;
      const next = items[it.i + 1];
      const attach = it.h.bare && has(prev) && !gap && !(it.h.slot && prev.inlineSlot)
        && (!it.h.slot || (!slotsLead && (!next || next.gap || !!next.h || !next.f.pcs.length && !next.f.strong && !next.f.ref || bareSlots.length >= jobsRoughly * 0.5)))
        || (it.h.bare && !it.h.slot && !!prev && !gap);
      if (attach && prev) {
        if (it.h.slot) { prev.slot = it.h.slot; prev.inlineSlot = true; prev.saidAny = it.h.slot === 'any'; }
        if (it.h.jobType) prev.jobType = it.h.jobType;
      } else {
        // A job number waiting for its address keeps waiting ("JB1 / AM / 12 Example Road").
        if (prev !== null && !prev.pcs.length && !prev.strong && !prev.building) prev.slot = it.h.slot ?? prev.slot;
        else close();
        section = { slot: it.h.slot ?? section.slot, jobType: it.h.jobType ?? (it.h.slot ? section.jobType : null) };
        gap = false;
      }
      continue;
    }
    if (it.greet && !isAddr(f)) { if (t) skip(it.original); else skipped.push(it.original); continue; }
    const d = cur as Draft | null;
    const address = isAddr(f);
    const cancelled = CANCELLED.test(t);
    if (cancelled && d && !address && !f.ref && !gap) { d.cancelled = true; continue; }
    if (!address && !f.ref) {
      // Not an address: a town line inside a job is kept; an AM/PM or job type said in passing still counts.
      const town = has(d) && !gap && !d.pcs.length && lettersOnly(f.rest) && !NOTE.test(f.rest) && f.rest.split(/\s+/).length <= 4 && !d.inlineSlot;
      const words = f.rest.replace(/^(?:slot|time|window|appointment|appt|tel|phone|mobile|mob|email|job type|type)$/i, '').replace(LABEL_KEEP, ' ').replace(LABEL_PHONE, ' ').replace(/[^a-z]/gi, '');
      if (!words) { if (d && !gap) { if (f.slot && !d.inlineSlot) { d.slot = f.slot; d.inlineSlot = true; d.both = f.both; } d.jobType ??= f.jobType; } }
      else if (town) d.parts.push(f.rest);
      else {
        if (d && !gap && (d.pcs.length || d.strong) && f.slot && !d.inlineSlot && !/\b(?:call|ring|after|before)\b/i.test(t)) { d.slot = f.slot; d.inlineSlot = true; }
        if (d && !gap && f.jobType) d.jobType = f.jobType;
        skip(it.original);
      }
      continue;
    }
    const samePc = f.pcs.length > 0 && !!d && f.pcs.every((p) => d.pcs.includes(p));
    const fresh = !d || it.numbered
      || (!!f.ref && (d.ref !== null || ((refsLead || gap) && has(d))))
      || (f.pcs.length > 0 && d.pcs.length > 0 && !(f.barePc && samePc))
      || (!f.barePc && address && ((d.pcs.length > 0 && (d.strong || d.building)) || (d.strong && (f.strong || (f.whole && !f.pcs.length))) || (gap && d.strong) || (gap && d.building && !f.pcs.length && f.strong && d.inlineSlot) || (d.building && d.inlineSlot && !f.pcs.length)));
    if (fresh) open(after);
    const c = cur as unknown as Draft;
    gap = false;
    c.ref ??= f.ref;
    if (f.slot) { c.slot = f.slot; c.both = f.both; c.inlineSlot = true; c.saidAny = f.slot === 'any' && !f.both; }
    c.jobType = f.jobType ?? c.jobType;
    if (f.rest) c.parts.push(f.rest);
    c.pcs.push(...f.pcs.filter((p) => !c.pcs.includes(p)));
    c.strong ||= f.strong;
    c.building ||= f.streety;
    c.cancelled ||= cancelled;
  }
  close();
  return { drafts, skipped, names };
}

// ---------- CSV with a header ----------
function cells(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === sep && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
type Col = 'address' | 'postcode' | 'slot' | 'type' | 'ref' | 'drop' | 'other';
function columnOf(h: string): Col {
  if (/e-?mail|phone|\btel\b|mobile|\bmob\b/.test(h)) return 'drop';
  if (/post ?code/.test(h)) return 'postcode';
  if (/\bref\b|reference|\border\b|\buprn\b|\bid\b|\bjob( ?(no|num|number|id|#))?\.?$|^(no|number|#)\.?$|\bwo\b/.test(h)) return 'ref';
  if (/address|street|property$|\bhouse|\bflat\b|\btown\b|\bcity\b|\barea\b|\broad\b/.test(h)) return 'address';
  if (/slot|window|time|am\/pm|appointment|appt|session/.test(h)) return 'slot';
  if (/name|tenant|contact|customer|client|occupier|resident|note|comment|access/.test(h)) return 'drop';
  if (/type|work|task|trade|description/.test(h)) return 'type';
  return 'other';
}
/** A CSV or a table pasted from a spreadsheet, if one of the first lines names its columns. */
function readTable(text: string): Draft[] | null {
  const lines: string[] = [];
  for (const l of text.replace(/\r\n?/g, '\n').split('\n')) {
    // A quoted cell can hold a new line.
    const open = lines.length && (lines[lines.length - 1].match(/"/g)?.length ?? 0) % 2 === 1;
    if (open) lines[lines.length - 1] += `, ${l.trim()}`; else if (l.trim()) lines.push(l.trim().slice(0, MAX_LINE));
  }
  const sepOf = (l: string) => ['\t', '|', ';', ','].find((s) => l.includes(s));
  const at = lines.slice(0, 15).findIndex((l) => {
    if (/\d/.test(l.replace(/address ?(line )?\d/gi, '')) || !sepOf(l) && !/^(address|post ?code)$/i.test(l.trim())) return false;
    const cols = cells(l, sepOf(l) ?? ',').map((h) => columnOf(h.toLowerCase()));
    return cells(l, sepOf(l) ?? ',').every((h) => h.split(/\s+/).length <= 5) && !l.includes(':') && !cells(l, sepOf(l) ?? ',').some((h) => streetWord.test(h)) && (cols.includes('address') || cols.includes('postcode')) && cols.filter((c) => c !== 'other').length > 1;
  });
  if (at < 0) return null;
  const sep = sepOf(lines[at]);
  if (!sep) return null;
  const cols = cells(lines[at], sep).map((h) => columnOf(h.toLowerCase()));
  const pick = (c: string[], k: Col) => c.filter((v, i) => cols[i] === k && v);
  const out: Draft[] = [];
  for (const l of lines.slice(at + 1)) {
    const c = cells(l, sep);
    if (c.every((x) => /^[-: ]*$/.test(x))) continue;
    const addr = pick(c, cols.includes('address') ? 'address' : 'other').map((x) => x.replace(/\n/g, ', ')).join(', ');
    const pcs = postcodes(cols.includes('postcode') ? pick(c, 'postcode').join(' ') : addr).found;
    const half = pcs.length ? null : halfPostcode(pick(c, 'postcode').join(' '));
    if (!pcs.length && !evidenceIn(addr) && !half) continue;
    const slotText = (cols.includes('slot') ? pick(c, 'slot').join(' ') : l).replace(DATE_RE, ' ');
    const s = takeSlot(slotText);
    const parts = [addr, ...pcs.filter((p) => !postcodes(addr).found.includes(p)), ...(half && !addr.toUpperCase().includes(half) ? [half] : [])];
    out.push({ ...draft(false), ref: cleanRef(pick(c, 'ref')[0]), slot: s.slot, both: s.both, saidAny: s.slot === 'any' && !s.both, jobType: jobTypeOf(cols.includes('type') ? pick(c, 'type').join(' ') : pick(c, 'other').join(' ')), parts, pcs });
  }
  return out;
}

// ---------- putting it together ----------
const keyOf = (s: { address: string }) => s.address.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/road/g, 'rd').replace(/street/g, 'st').replace(/avenue/g, 'ave');
const lead = (address: string) => address.split(',').slice(0, unitStart.test(address) ? 2 : 1).join(',');
const TEXT: Record<ReasonCode, string> = {
  no_postcode: 'No postcode, so it can’t go on the map',
  half_postcode: 'Only half a postcode',
  two_postcodes: 'Two postcodes – is this the right one?',
  no_slot: 'Doesn’t say AM or PM',
  both_slots: 'Says AM and PM',
  name: 'We left out some words that looked like a name',
  duplicate: 'Looks like the same address twice',
  no_number: 'No house number',
  several: 'Might be more than one job. If so, go back to the message and put each on its own line',
  cancelled: 'Says it’s cancelled',
  after_signoff: 'After the sign-off – is it the sender’s address?',
};
const because = (code: ReasonCode, text = TEXT[code]): Reason => ({ code, text });

/** "12, 14 and 16 Example Road", or two whole addresses in one. */
const several = (address: string) => address.split(',').filter((p) => numberStart.test(p.trim()) && streetWord.test(p)).length > 1
  || /(?:^|,\s*)\d+[a-z]?\s*(?:,|and|&|\+)\s*\d+[a-z]?\s*(?:and|&|\+|,)?\s*(?:\d+[a-z]?\s+)?[a-z]/i.test(address);
/** What's still wrong with the address itself (used again after an edit). */
export function addressReasons(address: string): Reason[] {
  const { found, text } = postcodes(address);
  const out: Reason[] = [];
  if (!found.length) out.push(halfPostcode(address) ? because('half_postcode') : because('no_postcode'));
  if (!/\d/.test(text.replace(PC_RE, '').replace(halfPostcode(address) ?? /$^/, '')) && !namedBuilding.test(text)) out.push(because('no_number'));
  if (several(address)) out.push(because('several'));
  return out;
}

const commonPieces = (texts: string[]): Set<string> => {
  const n = new Map<string, number>();
  for (const t of texts) for (const p of new Set(postcodes(t).text.replace(PC_RE, ',').split(/[,\n]/).map((x) => x.trim().toLowerCase()).filter((x) => x && lettersOnly(x)))) n.set(p, (n.get(p) ?? 0) + 1);
  return new Set([...n].filter(([p, k]) => k > 1 && !new RegExp(`^(?:${TITLES}|${HONOURS}|${LABELS})\\b`).test(p) && !FIRST_NAMES.has(p.split(' ')[0])).map(([p]) => p));
};

/** The jobs without the "is this right?" step, as `parseList` has always returned them. */
export function parseList(text: string): ParsedStop[] {
  return build(text).rows.map(({ d, c }) => ({ ref: d.ref, address: c.address, postcode: c.postcode, slot: d.slot ?? 'any', jobType: d.jobType }));
}

function build(text: string) {
  const table = readTable(text);
  const read = table ? { drafts: table, skipped: [] as string[], names: 0 } : readLines(text);
  const raw = read.drafts.map((d) => d.parts.join('\n'));
  const common = commonPieces(raw);
  const rows = read.drafts.map((d, i) => ({ d, c: cleanAddress(raw[i], common) })).filter(({ c }) => c.address);
  return { rows, skipped: read.skipped };
}

/** Read a pasted message or file: the jobs, each with plain-word reasons where it isn't sure. */
export function readList(text: string): ListRead {
  const { rows, skipped } = build(text);
  const noSlots = rows.length > 0 && rows.every(({ d }) => d.slot === null);
  const noPostcodes = rows.length > 1 && rows.every(({ c }) => !c.pcs.length);
  const named = rows.filter(({ c }) => c.name !== 'no').length;
  // Names on most jobs is just how this list is laid out, so there's nothing to check.
  const namesUsual = rows.length >= 3 && named >= rows.length / 2;
  const seen: { key: string; ref: string | null }[] = [];
  const stops = rows.map(({ d, c }): ReadStop => {
    const address = c.address.replace(ANY_TIME, ' ').replace(/\s{2,}/g, ' ').replace(/(?:\s*,\s*)+/g, ', ').replace(/^[,\s]+|[,\s]+$/g, '');
    const reasons = addressReasons(address).filter((r) => !(noPostcodes && (r.code === 'no_postcode' || r.code === 'half_postcode')));
    if (c.pcs.length > 1) reasons.push(because('two_postcodes'));
    if (d.cancelled) reasons.push(because('cancelled'));
    // "Example House SW17 0AA: flats 1, 4 and 7"
    if (/\bflats\s*:?\s*\d/i.test(d.parts.join(' ')) && !reasons.some((x) => x.code === 'several')) reasons.push(because('several'));
    if (d.both) reasons.push(because('both_slots'));
    else if (d.slot === null && !noSlots) reasons.push(because('no_slot'));
    if (c.name === 'maybe' && !namesUsual) reasons.push(because('name'));
    if (d.after) reasons.push(because('after_signoff'));
    const key = keyOf({ address });
    if (seen.some((s) => s.key === key)) reasons.push(because('duplicate'));
    else if (d.ref && seen.some((s) => s.ref === d.ref)) reasons.push(because('duplicate', 'Same job number as another one'));
    seen.push({ key, ref: d.ref });
    return { ref: d.ref, address, postcode: c.postcode, slot: d.slot ?? 'any', jobType: d.jobType, reasons };
  }).filter((s) => s.address);
  return { stops, skipped, tomorrow: /\b(?:tomorrow|tomoz|tmrw|tomo)\b/i.test(text), noSlots, noPostcodes, manyDays: new Set([...text.matchAll(/^[\s*_]*(mon|tue|wed|thu|fri|sat|sun)[a-z]*(?:\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+[a-z]+)?)?[\s*_:.-]*$/gim)].map((m) => m[1].toLowerCase())).size > 1 };
}

/** One address as it will be saved: names and phones out, the postcode found. Used after an edit, and by the server. */
export function tidyAddress(raw: string, others: string[] = []): { address: string; postcode: string | null } {
  const { address, postcode } = cleanAddress(raw.slice(0, 400), commonPieces([raw, ...others]));
  return { address, postcode };
}

const SLOTS: Slot[] = ['am', 'pm', 'any'];
const TYPES: JobType[] = ['lgsr', 'service', 'repair', 'other'];
/** What the browser sent back, checked and cleaned again: the server never takes its word for it. */
export function cleanStops(input: unknown): ParsedStop[] {
  if (!Array.isArray(input)) return [];
  const rows = input.slice(0, 500).filter((s): s is Record<string, unknown> => !!s && typeof s === 'object' && typeof (s as Record<string, unknown>).address === 'string');
  const all = rows.map((r) => String(r.address).slice(0, 400));
  const common = commonPieces(all);
  return rows.map((r, i) => {
    const c = cleanAddress(all[i], common);
    return {
      ref: typeof r.ref === 'string' ? cleanRef(r.ref) : null, address: c.address, postcode: c.postcode,
      slot: SLOTS.includes(r.slot as Slot) ? (r.slot as Slot) : 'any', jobType: TYPES.includes(r.jobType as JobType) ? (r.jobType as JobType) : null,
    };
  }).filter((s) => /[a-z]/i.test(s.address));
}

/** A name for the list, typed by the engineer: no phone numbers or "Mrs Sample". */
export const cleanTitle = (raw: string | null | undefined) => stripTitled(String(raw ?? '').replace(PHONE_RE, ' ').replace(EMAIL_RE, ' ')).seg.replace(/\s{2,}/g, ' ').trim().slice(0, 80);
/** Short form for messages: "Flat 2, 40 Bedford Hill". */
export const shortStop = lead;
