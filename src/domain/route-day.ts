/**
 * RD: Route day – the maths, no database. A day's list of addresses (15–40 is normal for contract work) with
 * AM (9–1) and PM (1–6) windows. The problem it solves: what to do next, in what order, so the AMs are all reached
 * by 1pm, the PMs get done after, and PMs near the morning route get a knock on the way.
 */
import { extractPostcode } from './postcode';
import type { Point } from './route';

export type Slot = 'am' | 'pm' | 'any';
export const SLOT_HOURS: Record<Slot, { from: number; to: number; label: string }> = {
  am: { from: 9 * 60, to: 13 * 60, label: 'AM 9–1' },
  pm: { from: 13 * 60, to: 18 * 60, label: 'PM 1–6' },
  any: { from: 9 * 60, to: 18 * 60, label: 'Any time' },
};
/** Assumed: about 15 minutes at each stop (a knock, or a quick job). Easy to change. */
export const MINUTES_PER_STOP = 15;
/** A PM this close to where Gary is (or is going next) in the morning is worth a knock on the way. */
export const CHANCE_IT_MINUTES = 4;

export type JobType = 'lgsr' | 'service' | 'repair' | 'other';
export const JOB_TYPES: [JobType, string][] = [['lgsr', 'Gas safety check'], ['service', 'Service'], ['repair', 'Repair'], ['other', 'Other']];
export interface ParsedStop { ref: string | null; address: string; postcode: string | null; slot: Slot; jobType: JobType | null }

const JOB_RES: [JobType, RegExp][] = [
  ['repair', /\b(repairs?|breakdown|fault|no heat(ing)?|leak)\b/i],
  ['service', /\b(service|servicing|annual service)\b/i],
  ['lgsr', /\b(lgsr|cp12|gas safety( check| record)?|landlord('?s)? (gas )?(check|cert(ificate)?)|gsr)\b/i],
];
/** "Repair", "LGSR", "service" anywhere on the line → its job type, or null if it doesn't say. */
export function jobTypeOf(text: string): JobType | null {
  for (const [t, re] of JOB_RES) if (re.test(text)) return t;
  return null;
}
/** UK phone numbers in a pasted line: never kept (contract lists are addresses, not the tenant's details). */
const PHONE_RE = /(?:\+44\s?|\b0)(?:\d[\s-]?){9,10}\b/g;

const AM_RE = /\b(am|a\.m\.|morning)\b|\b0?9(:00)?\s*(-|–|to)\s*1(2|3)?(:00)?\s*(pm)?\b|\b8\s*(-|–|to)\s*1\b/i;
const PM_RE = /\b(pm|p\.m\.|afternoon)\b|\b1(3)?(:00)?\s*(-|–|to)\s*(6|18)(:00)?\b|\b12\s*(-|–|to)\s*(5|6)\b/i;
const REF_RE = /^\s*([A-Z]{0,4}[-/]?\d{4,}[A-Z0-9-]*)\s*[,\t;|]/i;

function slotOf(text: string): Slot {
  const am = AM_RE.test(text);
  const pm = PM_RE.test(text);
  if (am && !pm) return 'am';
  if (pm && !am) return 'pm';
  // "9-1" matches AM, and "AM" may also contain "1-6"? Prefer the explicit word.
  if (/\bam\b/i.test(text)) return 'am';
  if (/\bpm\b/i.test(text)) return 'pm';
  return 'any';
}

const tidy = (s: string) => s.replace(PHONE_RE, ' ').replace(/\s*[,;|\t]\s*/g, ', ').replace(/(,\s*)+/g, ', ').replace(/\s{2,}/g, ' ').replace(/^[,\s]+|[,\s]+$/g, '');

/** Split one CSV line, honouring quotes. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if ((ch === ',' || ch === '\t' || ch === ';') && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/**
 * Read a pasted list or an uploaded CSV / text file: one address per line, with AM / PM / "9-1" / "1-6" anywhere on
 * the line and a job number at the start if there is one. A CSV with a header row (address, postcode, slot / window
 * / time, ref / job) is read by column. Blank lines are ignored; lines with no address at all are dropped.
 */
export function parseList(text: string): ParsedStop[] {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const head = cells(lines[0]).map((h) => h.toLowerCase());
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const hasHeader = col('address', 'postcode', 'post code') >= 0 && !extractPostcode(lines[0]);
  const out: ParsedStop[] = [];
  if (hasHeader) {
    const ia = col('address', 'street', 'property'), ip = col('postcode', 'post code'), is = col('slot', 'window', 'time', 'am/pm', 'appointment'), it = col('type', 'work');
    const ir = head.findIndex((h, i) => i !== it && ['ref', 'job', 'order', 'id'].some((n) => h.includes(n)));
    for (const l of lines.slice(1)) {
      const c = cells(l);
      const postcode = extractPostcode(ip >= 0 ? c[ip] ?? '' : l);
      const address = tidy(ia >= 0 ? c[ia] ?? '' : c.filter((_, i) => i !== is && i !== ir && i !== it).join(', '));
      if (!address && !postcode) continue;
      const addr = postcode && !address.toUpperCase().includes(postcode) ? `${address}${address ? ', ' : ''}${postcode}` : address;
      out.push({ ref: ir >= 0 ? c[ir] || null : null, address: tidy(addr), postcode, slot: slotOf(is >= 0 ? c[is] ?? '' : l), jobType: jobTypeOf(it >= 0 ? c[it] ?? '' : l) });
    }
    return out;
  }
  for (const l of lines) {
    const refMatch = l.match(REF_RE);
    const ref = refMatch && !extractPostcode(refMatch[1]) ? refMatch[1] : null;
    let rest = ref ? l.slice(refMatch![0].length) : l;
    const slot = slotOf(rest);
    const jobType = jobTypeOf(rest);
    rest = rest.replace(AM_RE, ' ').replace(PM_RE, ' ').replace(/\b(am|pm)\b/gi, ' ');
    for (const [, re] of JOB_RES) rest = rest.replace(re, ' ');
    const address = tidy(rest);
    if (!/[a-z]/i.test(address)) continue;
    out.push({ ref, address, postcode: extractPostcode(address), slot, jobType });
  }
  return out;
}

export interface PlanStop { id: string; slot: Slot; point: Point | null }
export interface PlannedStop { id: string; eta: number; /** AM reached after 1pm, or PM after 6pm. */ late: boolean; /** A PM done before 1pm: knock and see. */ early: boolean; legMinutes: number | null }
export type Minutes = (a: Point, b: Point) => number;

/** Nearest-next from `from` through `stops`. Stops with no map point go at the end, in list order. */
function nearestNext(from: Point | null, stops: PlanStop[], minutes: Minutes): PlanStop[] {
  const left = stops.filter((s) => s.point);
  const out: PlanStop[] = [];
  let at = from;
  while (left.length) {
    let k = 0;
    if (at) { let best = Infinity; left.forEach((s, i) => { const m = minutes(at!, s.point!); if (m < best) { best = m; k = i; } }); }
    const [s] = left.splice(k, 1);
    out.push(s);
    at = s.point;
  }
  return [...out, ...stops.filter((s) => !s.point)];
}

/**
 * The rest of the day in order. Before 1pm: the AMs (and "any time") nearest-next from where Gary is, then the PMs
 * from the last AM. From 1pm: everything left, nearest-next (any AMs still open are now late). ETAs start at `now`
 * (or 9am), add the drive, and `perStop` minutes at each.
 */
export function planRest(from: Point | null, stops: PlanStop[], now: number, minutes: Minutes, perStop = MINUTES_PER_STOP): PlannedStop[] {
  const morning = now < SLOT_HOURS.am.to;
  const first = morning ? stops.filter((s) => s.slot !== 'pm') : stops;
  const second = morning ? stops.filter((s) => s.slot === 'pm') : [];
  const a = nearestNext(from, first, minutes);
  const lastA = [...a].reverse().find((s) => s.point)?.point ?? from;
  const order = [...a, ...nearestNext(lastA, second, minutes)];
  let t = Math.max(now, SLOT_HOURS.am.from);
  let at = from;
  return order.map((s) => {
    const leg = at && s.point ? minutes(at, s.point) : null;
    t += leg ?? 0;
    if (s.slot === 'pm' && t < SLOT_HOURS.pm.from && !morning) t = SLOT_HOURS.pm.from;
    const eta = t;
    t += perStop;
    if (s.point) at = s.point;
    return { id: s.id, eta, legMinutes: leg, late: eta > SLOT_HOURS[s.slot].to, early: s.slot === 'pm' && eta < SLOT_HOURS.pm.from };
  });
}

/** In the morning: PMs within a few minutes of where Gary is or where he's going next – worth a knock in passing. */
export function chanceIt(at: Point | null, next: Point | null, pms: PlanStop[], minutes: Minutes, limit = 3): string[] {
  const near = (p: Point) => [at, next].some((x) => x && minutes(x, p) <= CHANCE_IT_MINUTES);
  return pms.filter((s) => s.point && near(s.point)).sort((x, y) => minutes(at ?? next!, x.point!) - minutes(at ?? next!, y.point!)).slice(0, limit).map((s) => s.id);
}

/** "9:45" from minutes after midnight. */
export const clockText = (mins: number) => { const m = Math.round(mins); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
