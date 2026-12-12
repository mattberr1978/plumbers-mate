/**
 * SR2: offer the round slot by text. About 5 weeks before a visit pencilled on a round day, the customer is offered
 * that day and a 2-hour window. YES books it, OTHER gets two more choices, no reply gets one nudge and then lands on
 * the "Not answered" list. Pure rules – the timings are the backlog's defaults (Assumed) and easy to change here.
 */
import { dayLabel } from './booking';
import { formatHour } from './time';

/** Assumed: the offer goes this many days before the pencilled visit. */
export const OFFER_DAYS = 35;
/** Assumed: one nudge this many days after the offer if there's no reply. */
export const NUDGE_AFTER_DAYS = 4;
/** Assumed: this many days after the nudge with still no reply → "Not answered". */
export const UNANSWERED_AFTER_DAYS = 4;
/** The window offered to the customer, from the pencilled start time. */
export const WINDOW_HOURS = 2;

const suffix = (t: string) => (Number(t.slice(0, 2)) >= 12 ? 'pm' : 'am');
const plus = (t: string, hours: number) => `${String(Number(t.slice(0, 2)) + hours).padStart(2, '0')}${t.slice(2)}`;

/** '09:00' → '9–11am', '11:00' → '11am–1pm', '12:00' → '12–2pm'. */
export function windowWords(time: string): string {
  const end = plus(time, WINDOW_HOURS);
  const a = formatHour(time);
  return suffix(time) === suffix(end) ? `${a.slice(0, -2)}–${formatHour(end)}` : `${a}–${formatHour(end)}`;
}

/** "1 A Rd, 2 B Rd and 3 C Rd" – at most 4, then "and N more". */
export function addressList(addresses: string[]): string {
  if (addresses.length <= 1) return addresses[0] ?? '';
  if (addresses.length > 4) return `${addresses.slice(0, 4).join(', ')} and ${addresses.length - 4} more`;
  return `${addresses.slice(0, -1).join(', ')} and ${addresses[addresses.length - 1]}`;
}

/** The first line of an address: '4 Elm Road, Lee, SE12 9XX' → '4 Elm Road'. */
export const firstLine = (address: string) => (address.split(/[,\n]/)[0] ?? '').trim();

const REPLY = 'Reply YES to book, or OTHER for a different day.';

export function offerText(o: { business: string; first: string; area: string; date: string; time: string; addresses: string[]; gasSafety: boolean }): string {
  const what = o.gasSafety ? 'gas safety check' : 'boiler service';
  if (o.addresses.length <= 1) {
    const keep = o.gasSafety ? ' Your certificate keeps its current expiry date.' : '';
    return `${o.business}: your ${what} is due. ${o.first}'s in ${o.area} on ${dayLabel(o.date)} – can he come ${windowWords(o.time)}?${keep} ${REPLY}`;
  }
  const keep = o.gasSafety ? ' Your certificates keep their current expiry dates.' : '';
  return `${o.business}: the ${what}s at ${addressList(o.addresses)} are due. ${o.first} can do them all on ${dayLabel(o.date)} from ${formatHour(o.time)}.${keep} ${REPLY}`;
}

export function nudgeText(o: { business: string; first: string; date: string; time: string }): string {
  return `${o.business}: just checking – can ${o.first} come on ${dayLabel(o.date)}, ${windowWords(o.time)}? ${REPLY}`;
}

export function choicesText(o: { business: string; first: string; choices: { date: string; time: string }[] }): string {
  if (!o.choices.length) return `${o.business}: ${o.first} will ring you to sort a day.`;
  const list = o.choices.map((c, i) => `${i + 1}) ${dayLabel(c.date)} ${windowWords(c.time)}`).join(' or ');
  const nums = o.choices.length === 1 ? '1' : '1 or 2';
  return `${o.business}: ${o.first} can do ${list}. Reply ${nums}, or CALL and ${o.first} will ring you.`;
}

const firstWord = (body: string) => (body.trim().split(/\s+/)[0] ?? '').replace(/[^a-z]/gi, '').toUpperCase();

/** A reply asking for a different day: the first word is OTHER, or CHANGE (kept from B4). */
export function isOther(body: string): boolean {
  return ['OTHER', 'CHANGE'].includes(firstWord(body));
}

/** A reply asking Gary to ring them: the first word is CALL. */
export function isCall(body: string): boolean {
  return firstWord(body) === 'CALL';
}

/** "1", "2.", "option 1" → the number; anything else → null. */
export function choiceNumber(body: string): 1 | 2 | null {
  const m = /^\s*(?:option\s*)?([12])\s*[.)!]?\s*$/i.exec(body);
  return m ? (Number(m[1]) as 1 | 2) : null;
}
