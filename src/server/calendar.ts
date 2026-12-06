import { randomBytes } from 'node:crypto';
import { and, eq, gte, asc, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, engineers, enquiries, type Engineer } from '@/db/schema';
import { bookingDays } from '@/domain/booking';
import { buildIcs, type IcsEvent } from '@/domain/ical';
import { inboxLabel } from './inbox';
import type { Clock } from '@/domain/time';
import { isFeatureOn } from './features';
import { mergeSettings } from './settings';

/** The private calendar address's secret, made on first use. Stored in settings (no customer data involved). */
export async function ensureCalendarSecret(db: Db, eng: Engineer): Promise<string> {
  if (eng.settings.calendarSecret) return eng.settings.calendarSecret;
  return resetCalendarSecret(db, eng.id);
}

/** A new secret: the old link stops working straight away. */
export async function resetCalendarSecret(db: Db, engId: string): Promise<string> {
  const secret = randomBytes(24).toString('base64url');
  await mergeSettings(db, engId, { calendarSecret: secret });
  return secret;
}

export async function findEngineerByCalendarSecret(db: Db, secret: string): Promise<Engineer | null> {
  if (secret.length < 20) return null;
  const [row] = await db.select().from(engineers).where(sql`${engineers.settings}->>'calendarSecret' = ${secret}`);
  return row ?? null;
}

/** The .ics text for one engineer, or null while the calendarFeed (or bookIt) feature is off. No phone numbers go in it. */
export async function calendarFeed(db: Db, eng: Engineer, clock: Clock, appUrl: string): Promise<string | null> {
  if (!isFeatureOn(eng, 'calendarFeed') || !isFeatureOn(eng, 'bookIt')) return null;
  const today = bookingDays(clock.now(), 1)[0].value;
  const rows = await withTenant(db, eng.id, (tx) =>
    tx.select({ b: bookings, e: enquiries }).from(bookings)
      .innerJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
      .where(and(eq(bookings.status, 'booked'), gte(bookings.bookedDate, today)))
      .orderBy(asc(bookings.startAt)),
  );
  const events: IcsEvent[] = rows.map(({ b, e }) => {
    const job = inboxLabel(e.jobType, e.source);
    const area = e.areaName || e.outcode;
    return {
      uid: `booking-${b.id}@plumbersmate`,
      stamp: b.updatedAt,
      summary: area ? `${job} – ${area}` : job,
      location: e.postcode || e.outcode || null,
      description: `Open the enquiry: ${appUrl.replace(/\/$/, '')}/inbox/${e.id}`,
      url: `${appUrl.replace(/\/$/, '')}/inbox/${e.id}`,
      start: b.startAt,
      end: b.endAt,
      allDayDate: b.slot === 'allday' ? b.bookedDate : null,
    };
  });
  return buildIcs(`${eng.businessName} bookings`, events);
}
