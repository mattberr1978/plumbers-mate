import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import type { EngineerSettings } from './types';

/* When calls ring the engineer, and what customers are promised. Everything is in London time. */

const TZ = 'Europe/London';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface Window { from: string; to: string }

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};

export function hourLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
}

/** London calendar date (YYYY-MM-DD) and minutes past midnight for an instant. */
function london(now: Date) {
  const z = toZonedTime(now, TZ);
  const date = `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`;
  return { date, day: z.getDay(), minutes: z.getHours() * 60 + z.getMinutes() };
}

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const dayOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const at = (date: string, hhmm: string) => fromZonedTime(`${date}T${hhmm}:00`, TZ);
const longDate = (date: string) => {
  const [, m, d] = date.split('-').map(Number);
  return `${DAYS[dayOf(date)]} ${d} ${MONTHS[m - 1]}`;
};

export function windowFor(day: number, s: EngineerSettings): Window | null {
  const w = s.answeringHours.find((x) => x.days.includes(day));
  return w ? { from: w.from, to: w.to } : null;
}

const hasHours = (s: EngineerSettings) => s.answeringHours.some((w) => w.days.length > 0);

export function isAway(now: Date, s: EngineerSettings): boolean {
  return !!s.away && london(now).date < s.away.until;
}

function activeOverride(now: Date, s: EngineerSettings) {
  return s.override && new Date(s.override.until) > now ? s.override : null;
}

/** First date on or after `from` that has hours, within two weeks. */
function firstDayWithHours(from: string, s: EngineerSettings): { date: string; window: Window } | null {
  for (let i = 0; i < 14; i++) {
    const date = addDays(from, i);
    const w = windowFor(dayOf(date), s);
    if (w) return { date, window: w };
  }
  return null;
}

export type CallReason = 'away' | 'divert' | 'busy' | 'free' | 'off' | 'hours' | 'outside';

export function callStatus(now: Date, s: EngineerSettings): { ringThrough: boolean; reason: CallReason; window: Window | null } {
  const l = london(now);
  const window = windowFor(l.day, s);
  if (isAway(now, s)) return { ringThrough: false, reason: 'away', window };
  // T1: these calls already rang him. Ringing again would divert straight back here, round and round.
  if (s.divertCalls) return { ringThrough: false, reason: 'divert', window };
  const o = activeOverride(now, s);
  if (o) return { ringThrough: o.mode === 'free', reason: o.mode, window };
  if (!s.ringThrough) return { ringThrough: false, reason: 'off', window };
  const inside = !!window && l.minutes >= mins(window.from) && l.minutes < mins(window.to);
  return { ringThrough: inside, reason: inside ? 'hours' : 'outside', window };
}

/** What the customer is told: "{first} will call you back {promise}". */
export function promise(now: Date, s: EngineerSettings): string {
  if (!hasHours(s)) return 'as soon as possible';
  const l = london(now);
  if (isAway(now, s)) {
    const back = firstDayWithHours(s.away!.until, s);
    return back ? `on ${longDate(back.date)} after ${hourLabel(back.window.from)} (away until then)` : 'as soon as possible';
  }
  // Busy today means no call-back today: promise the next day with hours.
  const busy = activeOverride(now, s)?.mode === 'busy';
  const today = busy ? null : windowFor(l.day, s);
  if (today && l.minutes < mins(today.from)) return `after ${hourLabel(today.from)} today`;
  if (today && l.minutes < mins(today.to)) return 'later today';
  const next = firstDayWithHours(addDays(l.date, 1), s);
  if (!next) return 'as soon as possible';
  const tomorrow = next.date === addDays(l.date, 1);
  return tomorrow ? `tomorrow after ${hourLabel(next.window.from)}` : `on ${DAYS[dayOf(next.date)]} after ${hourLabel(next.window.from)}`;
}

/** Start of the next window strictly after today (or from the away date if later). */
export function nextAnswerStart(now: Date, s: EngineerSettings): Date | null {
  const l = london(now);
  let from = addDays(l.date, 1);
  if (isAway(now, s) && s.away!.until > from) from = s.away!.until;
  const d = firstDayWithHours(from, s);
  return d ? at(d.date, d.window.from) : null;
}

export function endOfLondonDay(now: Date): Date {
  return at(addDays(london(now).date, 1), '00:00');
}

/** The most common start time across the week (earliest wins a tie). */
export function usualStart(s: EngineerSettings): string | null {
  const counts = new Map<string, number>();
  for (const w of s.answeringHours) counts.set(w.from, (counts.get(w.from) ?? 0) + w.days.length);
  const best = [...counts.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || mins(a[0]) - mins(b[0]))[0];
  return best ? best[0] : null;
}

export function awayLabel(s: EngineerSettings): string | null {
  return s.away ? longDate(s.away.until) : null;
}

export function isWorkday(now: Date, s: EngineerSettings): boolean {
  return !!windowFor(london(now).day, s);
}

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type StatusTone = 'ringing' | 'answerphone' | 'away';

/** One-line summary for the top of the engineer's inbox. */
export function statusLabel(now: Date, s: EngineerSettings): { text: string; tone: StatusTone } {
  const st = callStatus(now, s);
  const answerphone = (text: string) => ({ text, tone: 'answerphone' as const });
  switch (st.reason) {
    case 'away': {
      const [, m, d] = s.away!.until.split('-').map(Number);
      return { text: `Away until ${SHORT_DAYS[dayOf(s.away!.until)]} ${d} ${SHORT_MONTHS[m - 1]}`, tone: 'away' };
    }
    case 'divert':
      return answerphone('Calls you miss get a text back');
    case 'busy':
      return answerphone('Until midnight – you turned it on');
    case 'free':
      return { text: 'Until midnight – you turned it off', tone: 'ringing' };
    case 'off':
      return answerphone('All calls go to the answerphone (ringing is off in Hours)');
    case 'hours':
      return { text: `Calls ring you until ${hourLabel(st.window!.to)}`, tone: 'ringing' };
  }
  if (!hasHours(s)) return answerphone('No hours set');
  const l = london(now);
  if (st.window && l.minutes < mins(st.window.from)) return answerphone(`Calls ring you from ${hourLabel(st.window.from)}`);
  const next = firstDayWithHours(addDays(l.date, 1), s)!;
  const when = next.date === addDays(l.date, 1) ? 'tomorrow' : DAYS[dayOf(next.date)];
  return answerphone(`Calls ring you ${when} from ${hourLabel(next.window.from)}`);
}

/** One switch for the engineer: flip whether calls ring them right now (until midnight). */
export function answerphoneToggle(now: Date, s: EngineerSettings): { answerphoneOn: boolean; nextMode: 'free' | 'busy' | 'normal' } {
  const current = callStatus(now, s);
  const answerphoneOn = !current.ringThrough;
  const wantRing = answerphoneOn;
  const withoutOverride = callStatus(now, { ...s, override: null });
  if (activeOverride(now, s) && withoutOverride.ringThrough === wantRing) return { answerphoneOn, nextMode: 'normal' };
  return { answerphoneOn, nextMode: wantRing ? 'free' : 'busy' };
}

export type PresetId = 'weekdays' | 'weekdays_sat';
const WEEKDAYS = { days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' };
export const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'weekdays', label: 'Weekdays, 3pm–7pm' },
  { id: 'weekdays_sat', label: 'Weekdays 3pm–7pm, and Saturday 9am–1pm' },
];

export function presetHours(id: PresetId): EngineerSettings['answeringHours'] {
  return id === 'weekdays' ? [{ ...WEEKDAYS, days: [...WEEKDAYS.days] }] : [{ ...WEEKDAYS, days: [...WEEKDAYS.days] }, { days: [6], from: '09:00', to: '13:00' }];
}

/** Which preset (if any) the current hours match. */
export function currentPreset(s: EngineerSettings): PresetId | null {
  // Compare by value: the database hands keys back in its own order.
  const norm = (h: EngineerSettings['answeringHours']) => JSON.stringify(h.map((w) => [[...w.days].sort(), w.from, w.to]));
  const same = (a: EngineerSettings['answeringHours'], b: EngineerSettings['answeringHours']) => norm(a) === norm(b);
  return (['weekdays', 'weekdays_sat'] as PresetId[]).find((id) => same(presetHours(id), s.answeringHours)) ?? null;
}
