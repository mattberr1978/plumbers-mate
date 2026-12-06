import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, engineers } from '@/db/schema';
import { slotWord } from '@/domain/booking';
import { reminderTime, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { getEnquiry, sendCustomerSms } from './enquiries';
import { isFeatureOn } from './features';
import { render } from './templates';

/**
 * Cron job (run hourly): text each booked customer at 18:00 London the day before.
 * Once per booking; skips cancelled bookings, STOP and withheld numbers, bookings made after 18:00 the day
 * before (they were only just confirmed) and visits that have already started. Returns texts sent.
 */
export async function runBookingReminders(db: Db, p: Providers, clock: Clock): Promise<number> {
  const now = clock.now();
  let sent = 0;
  for (const eng of await db.select().from(engineers)) {
    if (!isFeatureOn(eng, 'bookIt')) continue;
    const candidates = await withTenant(db, eng.id, (tx) =>
      tx.select().from(bookings).where(and(eq(bookings.status, 'booked'), isNull(bookings.reminderSentAt), gt(bookings.startAt, now))),
    );
    for (const b of candidates) {
      if (!b.enquiryId) continue;
      const due = reminderTime(b.bookedDate);
      if (due > now || b.createdAt >= due) continue;
      // Claim first, so two overlapping cron runs can't both send.
      const claimed = await withTenant(db, eng.id, (tx) =>
        tx.update(bookings).set({ reminderSentAt: now }).where(and(eq(bookings.id, b.id), isNull(bookings.reminderSentAt))).returning(),
      );
      if (!claimed.length) continue;
      const e = await getEnquiry(db, eng.id, b.enquiryId);
      if (!e) continue;
      if (await sendCustomerSms(db, p, eng, e, 'booking_reminder', render(eng, 'bookingReminder', { slot: slotWord(b.slot, b.exactTime) }))) sent++;
    }
  }
  return sent;
}
