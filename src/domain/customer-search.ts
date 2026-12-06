/** Pure helpers for the "find a customer" search box. */

/** Under this many characters we don't search, we just show the most recent customers. */
export const MIN_SEARCH_CHARS = 3;
export const RECENT_COUNT = 10;

/** The words of a search, lower case, no punctuation clutter. */
export function searchWords(q: string): string[] {
  return q.toLowerCase().split(/[\s,]+/).map((w) => w.replace(/^[^\p{L}\p{N}+]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
}

/** Too short to search: show the recent customers instead. */
export const isShortSearch = (q?: string | null) => (q ?? '').trim().replace(/\s+/g, '').length < MIN_SEARCH_CHARS;

/**
 * If the search looks like a phone number (07700 900123, +447700 900123, 900123) the digits to look for inside a
 * stored number, without the 0 or 44 at the front. Otherwise null.
 */
export function phoneDigits(q: string): string | null {
  const t = q.trim();
  if (!/^\+?[\d\s\-().]+$/.test(t)) return null;
  let d = t.replace(/\D/g, '');
  if (d.length < MIN_SEARCH_CHARS) return null;
  if (d.startsWith('0044')) d = d.slice(4);
  else if (t.startsWith('+') && d.startsWith('44')) d = d.slice(2);
  else if (d.startsWith('44') && d.length >= 11) d = d.slice(2);
  else if (d.startsWith('0')) d = d.slice(1);
  return d.length >= 2 ? d : null;
}

/** "se12 9xx", "SE129XX" -> "SE129XX": for comparing postcodes. */
export const squash = (s: string) => s.replace(/\s+/g, '').toUpperCase();

/** Split text into pieces, flagging the ones that match a search word (for the yellow highlight). */
export function highlightParts(text: string, q?: string | null): { text: string; hit: boolean }[] {
  const words = [...new Set(searchWords(q ?? ''))].filter((w) => w.length >= 2).sort((a, b) => b.length - a.length);
  if (!text || !words.length) return [{ text, hit: false }];
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
  return text.split(re).filter((s) => s !== '').map((s) => ({ text: s, hit: words.includes(s.toLowerCase()) }));
}
