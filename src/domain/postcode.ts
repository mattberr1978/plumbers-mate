// All current UK postcode areas — used to reject false matches like "IN2 3RD".
const AREAS = new Set(
  ('AB AL B BA BB BD BH BL BN BR BS BT CA CB CF CH CM CO CR CT CV CW DA DD DE DG DH DL DN DT DY E EC EH EN EX FK FY G GL GU GY HA HD HG HP HR HS HU HX IG IM IP IV JE KA KT KW KY L LA LD LE LL LN LS LU M ME MK ML N NE NG NN NP NR NW OL OX PA PE PH PL PO PR RG RH RM S SA SE SG SK SL SM SN SO SP SR SS ST SW SY TA TD TF TN TQ TR TS TW UB W WA WC WD WF WN WR WS WV YO ZE').split(' '),
);

const FULL = /\b([A-Z]{1,2})(\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/g;
const OUT = /\b([A-Z]{1,2})(\d[A-Z\d]?)\b/g;

const SHORT_WORDS = new Set(['i', 'it', 'is', 'at', 'in', 'on', 'to', 'my', 'me', 'am', 'an', 'no', 'so', 'ok', 'of', 'or', 'if', 'be', 'we', 'he', 'up', 'us', 'do', 'go', 'hi', 'ah', 'oh', 'um', 'er', 'uh', 'as', 'by']);

/** Join runs of very short tokens, so spoken "S E 12 8 A B" becomes "SE128AB". */
function collapseSpelled(text: string): string {
  const tokens = text.split(/\s+/);
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length > 1) out.push(run.join(''));
    else out.push(...run);
    run = [];
  };
  for (const t of tokens) {
    // Spoken postcodes come out as 1–2 letters and 1–2 digit numbers ("S E 12 8 A B", "SE 3 7 AA"),
    // but short everyday words must not be glued on.
    if (/^(?:[A-Za-z]{1,2}|\d{1,2})$/.test(t) && !SHORT_WORDS.has(t.toLowerCase())) run.push(t);
    else {
      flush();
      out.push(t);
    }
  }
  flush();
  return out.join(' ');
}

function firstMatch(text: string): string | null {
  const upper = text.toUpperCase().replace(/[^A-Z0-9\s]/g, ' ');
  for (const m of upper.matchAll(FULL)) {
    if (AREAS.has(m[1])) return `${m[1]}${m[2]} ${m[3]}`;
  }
  for (const m of upper.matchAll(OUT)) {
    if (AREAS.has(m[1])) return `${m[1]}${m[2]}`;
  }
  return null;
}

/** Find a UK postcode (or just its outcode) in free text such as a voicemail transcript. */
export function extractPostcode(text: string | null | undefined): string | null {
  if (!text) return null;
  const cleaned = text.replace(/\d{10,}/g, ' ');
  return firstMatch(cleaned) ?? firstMatch(collapseSpelled(cleaned.replace(/'/g, '').replace(/[^A-Za-z0-9\s]/g, ' ')));
}

export function outcodeOf(pc: string): string {
  return pc.trim().toUpperCase().split(/\s+/)[0];
}

export function isFullPostcode(pc: string): boolean {
  return /^[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}$/.test(pc);
}
