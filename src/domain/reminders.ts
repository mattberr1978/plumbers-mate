/** Certificate due reminders: pure rules. Wording and the 30-day window are assumed (backlog R4) – easy to change here. */
import { longDate } from './gsr';

/** Assumed: text the landlord this many days before the record is due. */
export const REMIND_DAYS = 30;
/** Assumed: the "Due soon" list shows records due within this many days (and anything overdue). */
export const DUE_SOON_DAYS = 60;
/** A YES only counts if it answers a reminder sent this recently. */
export const REPLY_WINDOW_DAYS = 60;

export function daysUntil(dueIso: string, todayIso: string): number {
  return Math.round((Date.parse(`${dueIso}T12:00:00Z`) - Date.parse(`${todayIso}T12:00:00Z`)) / 86_400_000);
}

export function reminderText(business: string, first: string, address: string, dueIso: string): string {
  const d = new Date(`${dueIso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return `${business}: your gas safety check at ${address} is due by ${d}. Reply YES and ${first} will book you in. Reply STOP for no more texts.`;
}

/**
 * B4: the reminder when Gary has already pencilled them in ("Tue 9 Nov at 3pm"). Landlord and homeowner records say
 * when the check is due; boiler service records (no legal due date) just say it is due.
 */
export function pencilledReminderText(business: string, first: string, address: string, dueIso: string | null, when: string): string {
  const due = dueIso
    ? `your gas safety check at ${address} is due by ${new Date(`${dueIso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`
    : `your boiler service at ${address} is due`;
  return `${business}: ${due}. ${first} has pencilled you in for ${when}. Reply YES to confirm, or CHANGE and ${first} will call you. Reply STOP for no more texts.`;
}

export function isYes(body: string): boolean {
  return /^\s*(yes|yep|yeah|y)\s*[.!]*\s*$/i.test(body);
}

export function dueLabel(days: number): string {
  if (days < 0) return `Overdue by ${-days} ${-days === 1 ? 'day' : 'days'}`;
  if (days === 0) return 'Due today';
  if (days <= 31) return `Due in ${days} ${days === 1 ? 'day' : 'days'}`;
  return days <= 62 ? 'Due next month' : `Due in ${Math.round(days / 30)} months`;
}
export { longDate };
