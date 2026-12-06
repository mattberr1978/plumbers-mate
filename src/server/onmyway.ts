import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, enquiries, type Booking, type Engineer } from '@/db/schema';
import { londonDate, type Clock } from '@/domain/time';
import { outcodeOf } from '@/domain/postcode';
import type { Providers } from '@/providers';
import { isFeatureOn } from './features';
import { sendCustomerSms } from './enquiries';

export function onMyWayOn(eng: Engineer): boolean {
  return isFeatureOn(eng, 'bookIt') && isFeatureOn(eng, 'onMyWay');
}

/** Wording of the text (assumed – see backlog C4). Without a travel time it just says he's on his way. */
export function onMyWayText(first: string, minutes: number | null): string {
  if (minutes === null) return `${first}'s on his way.`;
  return `${first}'s on his way – about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}

/** Assumed start point: Gary's base postcode. Falls back to the enquiry's stored travel time. */
async function minutesAway(p: Providers, eng: Engineer, e: { postcode: string | null; travelMinutes: number | null }): Promise<number | null> {
  if (e.postcode) {
    const m = await p.travel.minutesFrom(outcodeOf(eng.basePostcode), e.postcode);
    if (m !== null) return Math.max(1, Math.round(m));
  }
  return e.travelMinutes === null ? null : Math.max(1, Math.round(e.travelMinutes));
}

export type OnMyWayResult = { sent: true; at: Date } | { sent: false; reason: string };

/**
 * Text the customer that Gary is on his way. Only for today's bookings, and only once per booking
 * (the booking is claimed before sending, so a double tap can't send two).
 */
export async function sendOnMyWay(db: Db, p: Providers, eng: Engineer, bookingId: string, clock: Clock): Promise<OnMyWayResult> {
  if (!onMyWayOn(eng)) throw new Error('On my way is switched off');
  const now = clock.now();
  const found = await withTenant(db, eng.id, (tx) =>
    tx.select().from(bookings).where(and(eq(bookings.id, bookingId), eq(bookings.status, 'booked'))).limit(1),
  );
  const b: Booking | undefined = found[0];
  if (!b || !b.enquiryId) throw new Error('Booking not found');
  if (b.bookedDate !== londonDate(now)) return { sent: false, reason: 'On my way is only for today’s jobs' };
  if (b.onMyWayAt) return { sent: false, reason: 'Already sent' };
  const claimed = await withTenant(db, eng.id, (tx) =>
    tx.update(bookings).set({ onMyWayAt: now }).where(and(eq(bookings.id, b.id), eq(bookings.status, 'booked'), isNull(bookings.onMyWayAt))).returning(),
  );
  if (!claimed.length) return { sent: false, reason: 'Already sent' };
  const [e] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries).where(eq(enquiries.id, b.enquiryId!)));
  if (!e) throw new Error('Enquiry not found');
  const minutes = await minutesAway(p, eng, e);
  const ok = await sendCustomerSms(db, p, eng, e, 'on_my_way', onMyWayText(eng.branding.ownerFirstName || eng.businessName, minutes));
  if (!ok) {
    // Nothing went out (no mobile number, opted out, rejected): let him try again or ring instead.
    await withTenant(db, eng.id, (tx) => tx.update(bookings).set({ onMyWayAt: null }).where(eq(bookings.id, b.id)));
    return { sent: false, reason: 'Couldn’t text this customer – ring them instead' };
  }
  return { sent: true, at: now };
}
