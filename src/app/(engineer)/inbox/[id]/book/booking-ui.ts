// AP7: the small rules the three booking screens (Book it, New job, Add a job) share, so they look and default alike.
import type { BookingSlot } from '@/domain/booking';
import { exactTimeOptions } from '@/domain/booking';
import type { CustomerKind } from '@/domain/customer';
import type { JobKind } from '@/domain/new-job';

/** A hidden field that says "the Text them switch was on this form", so an untouched old form still texts. */
export const TEXT_ASKED = 'textAsked';

/** Did Gary leave "Text them the booking" on? Forms without the switch text as they always did. */
export function wantsText(form: FormData): boolean {
  return !form.get(TEXT_ASKED) || form.get('textThem') === 'yes';
}

/** The engineer's start time (Your days), snapped to the nearest time in the list. Assumed 9am when not set. */
export function dayStart(settings: { rounds?: { start?: string } | null }): string {
  const want = /^\d{2}:\d{2}$/.test(settings.rounds?.start ?? '') ? settings.rounds!.start! : '09:00';
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const opts = exactTimeOptions();
  return opts.reduce((best, t) => (Math.abs(mins(t) - mins(want)) < Math.abs(mins(best) - mins(want)) ? t : best), opts[0]);
}

/**
 * Assumed (until Gary says): the job a saved customer usually needs – a landlord or agent a landlord gas check,
 * anyone else a boiler service. Nobody new gets a guess.
 */
export function usualKind(kind: CustomerKind | null | undefined): JobKind | null {
  if (!kind) return null;
  return kind === 'landlord' || kind === 'agent' ? 'landlord' : 'service';
}

/** One tile in the week strip: "Today" / "Wed" over the date, a dot if there's already work that day. */
export interface DayTile { value: string; top: string; num: string; mon: string | null; jobs: number; weekend: boolean; spoken: string }

export function dayTiles(days: { value: string; label: string }[], jobs: Record<string, unknown[]>): DayTile[] {
  return days.map((d, i) => {
    const [wd, num, mon] = d.label.split(' ');
    const n = jobs[d.value]?.length ?? 0;
    const name = i === 0 ? `Today, ${d.label}` : i === 1 ? `Tomorrow, ${d.label}` : d.label;
    return {
      value: d.value, top: i === 0 ? 'Today' : wd, num, mon: i === 0 || num === '1' ? mon : null, jobs: n,
      weekend: wd === 'Sat' || wd === 'Sun',
      spoken: `${name}${n ? ` – ${n} job${n === 1 ? '' : 's'} already` : ' – free'}`,
    };
  });
}

type Fit = { date: string; time: string; jobsThatDay: number };

/**
 * What Book it opens with. Changing a booking keeps it as it was; a day picked elsewhere (Add a job, a suggestion)
 * stays picked; otherwise the best fit by driving. The time is the least-driving slot on a day with work, else the
 * usual (All day for an install) or the engineer's start time.
 */
export function bookingDefault(o: {
  picked: string | null; pickedTime: string | null;
  current: { bookedDate: string; slot: BookingSlot; exactTime: string | null } | null;
  best: Record<string, Fit>; top: Fit | null; usual: BookingSlot | null; start: string;
}): { date: string | null; slot: BookingSlot; time: string; least: boolean } {
  const onDay = (date: string | null) => {
    const f = date ? o.best[date] : undefined;
    return f && f.jobsThatDay > 0 && !o.usual ? f : null;
  };
  if (o.current && !o.picked) return { date: o.current.bookedDate, slot: o.current.slot, time: o.current.exactTime ?? o.start, least: false };
  if (o.pickedTime) return { date: o.picked, slot: 'exact', time: o.pickedTime, least: !!onDay(o.picked) && onDay(o.picked)!.time === o.pickedTime };
  const date = o.picked ?? o.top?.date ?? null;
  const fit = onDay(date);
  if (fit) return { date, slot: 'exact', time: fit.time, least: true };
  if (!o.picked && o.top && !o.usual) return { date, slot: 'exact', time: o.top.time, least: false };
  return { date, slot: o.usual ?? 'exact', time: o.start, least: false };
}

/** The one green line after booking: "Booked for Tue 22 Dec, 9am ✓". */
export const bookedLine = (when: string) => `Booked for ${when} ✓`;

/** "Between Ola Bankole and Martin Gee · about +6 min extra driving" */
export function fitWords(b: { extra: number | null; after: string | null; before: string | null; jobsThatDay: number }): string {
  const where = b.jobsThatDay === 0 ? 'Nothing else booked that day' : b.after && b.before ? `Between ${b.after} and ${b.before}` : b.after ? `After ${b.after}` : `Before ${b.before}`;
  const drive = b.extra !== null && b.jobsThatDay > 0 ? (b.extra <= 2 ? ' · on your way – hardly any extra driving' : ` · about +${b.extra} min extra driving`) : '';
  return where + drive;
}

/** C7: a hidden field that says "the properties list was on this form", so unticking them all takes them off the visit. */
export const VISIT_ASKED = 'visitAsked';

/** C7: the landlord's other properties Gary ticked; undefined when the form had no list (keep what's booked). */
export function visitTicks(form: FormData): string[] | undefined {
  return form.get(VISIT_ASKED) ? form.getAll('visitProperty').map(String) : undefined;
}
