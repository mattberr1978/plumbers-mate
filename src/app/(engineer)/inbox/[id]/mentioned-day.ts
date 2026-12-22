import { londonDate } from '@/domain/time';

/**
 * AP3 smart default: the day a caller named in their message ("Thursday", "tomorrow"), as a London YYYY-MM-DD.
 * Counted from when they got in touch; a day that has already gone, or more than two weeks out, gives null.
 */
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WORD = new RegExp(`\\b(today|tomorrow|${DAYS.join('|')})\\b`, 'i');

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

export function mentionedDay(text: string | null | undefined, sentAt: Date, now: Date = new Date()): string | null {
  const word = text ? WORD.exec(text)?.[1].toLowerCase() : undefined;
  if (!word) return null;
  const from = londonDate(sentAt);
  let day: string;
  if (word === 'today') day = from;
  else if (word === 'tomorrow') day = addDays(from, 1);
  else day = addDays(from, ((DAYS.indexOf(word) - weekday(from) + 6) % 7) + 1);
  const today = londonDate(now);
  return day >= today && day <= addDays(today, 13) ? day : null;
}

/** Book it opens on the day they mentioned; otherwise the plain page, which leads with the best fits. */
export function bookItHref(id: string, day: string | null): string {
  return day ? `/inbox/${id}/book?pick=${day}` : `/inbox/${id}/book`;
}
