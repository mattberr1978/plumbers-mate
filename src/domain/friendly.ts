import { formatMoney } from './invoices';

const TZ = 'Europe/London';
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** "today", "tomorrow", "yesterday", "Tue 9 Dec" (year only when it isn't this year). Takes a YYYY-MM-DD London date. */
export function friendlyDay(iso: string, now: Date = new Date()): string {
  const today = ymd(now);
  if (iso === today) return 'today';
  if (iso === addDays(today, 1)) return 'tomorrow';
  if (iso === addDays(today, -1)) return 'yesterday';
  const d = new Date(`${iso}T12:00:00Z`);
  const text = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(',', '');
  return iso.slice(0, 4) === today.slice(0, 4) ? text : `${text} ${iso.slice(0, 4)}`;
}

/** "3pm", "9:30am" */
export function friendlyTime(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const mins = get('minute');
  return `${get('hour')}${mins === '00' ? '' : `:${mins}`}${get('dayPeriod').toLowerCase()}`;
}

/** "today 3pm", "tomorrow 9:30am", "Tue 9 Dec 3pm" */
export function friendlyWhen(d: Date, now: Date = new Date()): string {
  return `${friendlyDay(ymd(d), now)} ${friendlyTime(d)}`;
}

/** The little win after Mark paid. */
export function paidWin(paidPence: number, stillOwedPence: number): string {
  return `Nice one – ${formatMoney(paidPence)} in. ${stillOwedPence > 0 ? `${formatMoney(stillOwedPence)} still owed.` : 'Nothing else owed.'}`;
}

/** AP5: the green smile on a paid invoice, e.g. "Paid ✓ 12 Dec". */
export function paidTick(iso: string | undefined): string {
  if (!iso) return 'Paid ✓';
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${iso}T12:00:00Z`));
  return `Paid ✓ ${day}`;
}
