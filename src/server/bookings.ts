import { and, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, enquiries, type Booking, type Engineer, type Enquiry } from '@/db/schema';
import { BOOKING_SLOTS, isBookableDate, bookingWhen, dayLabel, bookingWindow, slotWord, type BookingSlot } from '@/domain/booking';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { isFeatureOn } from './features';
import { getEnquiry, sendCustomerSms } from './enquiries';
import { render } from './templates';
import { landlordVisitsOn, visitExtras } from './visit';
import { slotTooShort, visitList, visitMinutes } from '@/domain/visit';

/** `minutes`: how long an exact-time visit takes, if not the job type's usual length (J2: a boiler quote is a look round). */
export interface BookingInput {
  date: string; slot: BookingSlot; time?: string | null; minutes?: number | null;
  /** C7: the landlord's other properties on the same visit. Left out = keep what the booking already has. */
  extraPropertyIds?: string[] | null;
}

/** The live booking for an enquiry, if any. Only call this while the bookIt feature is on. */
export async function activeBooking(db: Db, engId: string, enquiryId: string): Promise<Booking | null> {
  const rows = await withTenant(db, engId, (tx) =>
    tx.select().from(bookings).where(and(eq(bookings.enquiryId, enquiryId), eq(bookings.status, 'booked'))).limit(1),
  );
  return rows[0] ?? null;
}

export function bookingText(b: Pick<Booking, 'bookedDate' | 'slot' | 'exactTime'>): string {
  return bookingWhen(b.bookedDate, b.slot, b.exactTime);
}

function mustBeOn(eng: Engineer) {
  if (!isFeatureOn(eng, 'bookIt')) throw new Error('Booking is switched off');
}

function check(input: BookingInput, now: Date) {
  if (!BOOKING_SLOTS.includes(input.slot)) throw new Error('Pick a time of day');
  if (!isBookableDate(now, input.date)) throw new Error('Pick a day from today to six months ahead');
}

/** Check a booking before anything is saved (throws the message to show Gary). */
export function checkBooking(eng: Engineer, input: BookingInput, now: Date, jobType: Enquiry['jobType']): void {
  mustBeOn(eng);
  check(input, now);
  const { end } = bookingWindow(input.date, input.slot, jobType, input.time, input.minutes);
  if (end <= now) throw new Error('That time has already gone');
}

/**
 * Book (or move) a job. One live booking per enquiry; the customer gets a confirmation text
 * (unless `text: false` – J2 jobs added by hand only text when Gary ticks the box).
 */
export async function bookEnquiry(db: Db, p: Providers, eng: Engineer, enquiryId: string, input: BookingInput, clock: Clock, opts: { text?: boolean } = {}): Promise<Booking> {
  mustBeOn(eng);
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) throw new Error('Enquiry not found');
  const now = clock.now();
  check(input, now);
  const existing = await activeBooking(db, eng.id, enquiryId);
  // C7: several of a landlord's properties on one visit take longer (per-property length × count).
  const several = landlordVisitsOn(eng);
  const extras = !several ? null : input.extraPropertyIds ? await visitExtras(db, eng, e, input.extraPropertyIds) : existing?.extraProperties ?? [];
  const minutes = input.minutes ?? (extras ? visitMinutes(e.jobType, extras.length + 1) : null);
  // A named slot only blocks its own hours, so a visit that's longer than the slot is refused (not squeezed in).
  const tooShort = extras?.length ? slotTooShort(input.slot, minutes) : null;
  if (tooShort) throw new Error(tooShort);
  const { start, end } = bookingWindow(input.date, input.slot, e.jobType, input.time, minutes);
  if (end <= now) throw new Error('That time has already gone');
  const exactTime = input.slot === 'exact' ? input.time! : null;
  const values = { bookedDate: input.date, slot: input.slot, exactTime, startAt: start, endAt: end, updatedAt: now, reminderSentAt: null, ...(extras ? { extraProperties: extras } : {}) };
  const row = await withTenant(db, eng.id, async (tx) => {
    const [b] = existing
      ? await tx.update(bookings).set(values).where(eq(bookings.id, existing.id)).returning()
      : await tx.insert(bookings).values({ engineerId: eng.id, enquiryId, status: 'booked', createdAt: now, ...values }).returning();
    await tx.update(enquiries).set({ status: 'booked', snoozedUntil: null, updatedAt: now }).where(eq(enquiries.id, enquiryId));
    return b;
  });
  if (opts.text !== false) {
    let body = render(eng, 'bookingConfirm', { day: dayLabel(row.bookedDate), slot: slotWord(row.slot, row.exactTime) });
    // C7: one text to the landlord listing every address on the visit.
    if (several && row.extraProperties.length) {
      const places = [...(e.address?.trim() ? [{ address: e.address, postcode: e.postcode }] : []), ...row.extraProperties];
      body += ` ${row.extraProperties.length + 1} properties: ${visitList(places)}.`;
    }
    await sendCustomerSms(db, p, eng, e, 'booking_confirm', body);
  }
  return row;
}

/** Cancel a booking: the customer gets a short apology and the enquiry goes back in the inbox. */
export async function cancelBooking(db: Db, p: Providers, eng: Engineer, enquiryId: string, clock: Clock): Promise<void> {
  mustBeOn(eng);
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) throw new Error('Enquiry not found');
  const b = await activeBooking(db, eng.id, enquiryId);
  if (!b) return;
  const now = clock.now();
  await withTenant(db, eng.id, async (tx) => {
    await tx.update(bookings).set({ status: 'cancelled', updatedAt: now }).where(eq(bookings.id, b.id));
    if (e.status === 'booked') await tx.update(enquiries).set({ status: 'open', updatedAt: now }).where(eq(enquiries.id, enquiryId));
  });
  await sendCustomerSms(db, p, eng, e, 'booking_cancel', render(eng, 'bookingCancel', { day: dayLabel(b.bookedDate), slot: slotWord(b.slot, b.exactTime) }));
}
