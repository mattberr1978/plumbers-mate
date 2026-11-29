/**
 * What counts as a "big job": a new boiler, a replacement, a back-boiler or regular-to-combi conversion,
 * a boiler quote, or a landlord with several properties. Gary hasn't confirmed the list yet, so it lives
 * here in one place – add or remove a pattern and the reader, the text and the inbox all follow.
 */

// A boiler or combi, but not "boiler service", "boiler pump", etc.
const BOILER = '(?:boiler|combi)s?(?!\\s+(?:service|servicing|repair|cover|insurance|pump|valve|pcb|part|parts|filter|gauge|thermostat|fan|board|hose|pressure|flue|cert|certificate))';
const COUNT = '(?:\\d{1,3}|two|three|four|five|six|seven|eight|nine|ten|several|multiple|a few|a couple of)';
const PROPERTIES = `${COUNT}\\s+(?:rental\\s+|rented\\s+|buy[- ]to[- ]let\\s+)?(?:properties|flats|houses|units|rentals)`;

export const BIG_JOB_PATTERNS: RegExp[] = [
  // "new combi", "replace my boiler", "install a boiler"
  new RegExp(`\\b(?:new|replac(?:e|es|ed|ing|ement)|install(?:ation|ing)?|upgrad(?:e|ing))\\b[\\w\\s-]{0,18}\\b${BOILER}`, 'i'),
  // "boiler replacement", "combi quote"
  new RegExp(`\\b${BOILER}[\\w\\s-]{0,15}\\b(?:replac(?:e|ed|ement)|quote|quoting|install(?:ation|ed)?|upgrade)\\b`, 'i'),
  // "quote for a boiler"
  new RegExp(`\\bquot(?:e|ing|ation)\\b[\\w\\s-]{0,25}\\b${BOILER}`, 'i'),
  // back boiler, or regular to combi
  /\bback[- ]boiler\b/i,
  /\bconver(?:t|ting|sion)\b[\w\s-]{0,30}\bcombi\b|\bregular\b[\w\s-]{0,15}\bto (?:a )?combi\b/i,
  // landlord with several properties, either way round
  new RegExp(`\\blandlord\\b[^.!?]{0,80}?\\b${PROPERTIES}\\b`, 'i'),
  new RegExp(`\\b${PROPERTIES}\\b[^.!?]{0,80}?\\blandlord\\b`, 'i'),
];

export const isBigJob = (text: string): boolean => BIG_JOB_PATTERNS.some((re) => re.test(text));

/** A few plain words for the alert text, e.g. "new combi quote". */
export function bigJobLabel(text: string): string {
  if (new RegExp(`\\blandlord\\b|\\b${PROPERTIES}\\b`, 'i').test(text) && !/\bback[- ]boiler\b/i.test(text)) return 'landlord, several properties';
  if (/\bback[- ]boiler\b|\bconver(?:t|ting|sion)\b|\bregular\b[\w\s-]{0,15}\bto (?:a )?combi\b/i.test(text)) return 'boiler conversion';
  if (/\bcombi\b/i.test(text)) return 'new combi quote';
  if (/\breplac/i.test(text) && !/\bquot/i.test(text)) return 'boiler replacement';
  return 'new boiler quote';
}

/** Old systems with a hot water tank usually need the cylinder dealing with when converting. */
export function conversionNote(text: string): string | null {
  return /\bback[- ]boiler\b|\bhot water (?:tank|cylinder)\b|\bcylinder\b|\bcopper tank\b/i.test(text) ? 'Conversion – copper cylinder likely' : null;
}
