import type { PhoneKind } from './types';

/** Twilio and carriers use these for withheld / anonymous caller ID. */
const WITHHELD = new Set(['', 'anonymous', 'restricted', 'unknown', 'private', 'unavailable', '+266696687', '266696687', '+7378742833', '+2562533', '+8656696']);

/** Normalise a UK number to E.164 (+44…). Returns null for anything that isn't a UK number. */
export function normalisePhone(raw: string): string | null {
  const s = (raw ?? '').replace(/[\s\-().]/g, '');
  let digits: string | null = null;
  if (/^\+44\d{9,10}$/.test(s)) digits = s.slice(3);
  else if (/^0044\d{9,10}$/.test(s)) digits = s.slice(4);
  else if (/^44\d{9,10}$/.test(s)) digits = s.slice(2);
  else if (/^0\d{9,10}$/.test(s)) digits = s.slice(1);
  if (!digits) return null;
  if (digits.startsWith('0')) return null;
  return `+44${digits}`;
}

export function isWithheld(raw: string): boolean {
  return WITHHELD.has((raw ?? '').trim().toLowerCase());
}

/** UK mobiles are 07xxx, excluding 070 (personal numbering) and 076 (pagers). */
export function isUkMobile(e164: string | null): boolean {
  return !!e164 && /^\+447[1-57-9]\d{8}$/.test(e164);
}

export function phoneKind(raw: string): PhoneKind {
  if (isWithheld(raw)) return 'withheld';
  const n = normalisePhone(raw);
  if (isUkMobile(n)) return 'mobile';
  if (n || /^\+?\d{6,15}$/.test((raw ?? '').replace(/[\s\-().]/g, ''))) return 'landline';
  return 'withheld';
}

/** Best stored form of a caller's number: E.164 for UK, cleaned raw for international, null if withheld. */
export function storedPhone(raw: string): string | null {
  if (phoneKind(raw) === 'withheld') return null;
  return normalisePhone(raw) ?? (raw ?? '').replace(/[\s\-().]/g, '');
}
