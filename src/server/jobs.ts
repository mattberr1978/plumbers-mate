import { and, asc, eq, gte, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, enquiries, type Engineer } from '@/db/schema';
import { bookingDays, dayLabel, slotWord } from '@/domain/booking';
import type { Clock } from '@/domain/time';
import { isFeatureOn } from './features';
import { inboxLabel } from './inbox';

/** Assumed: "this week" means today and the next 6 days. */
export const JOBS_DAYS = 7;

export interface JobRow {
  bookingId: string;
  enquiryId: string;
  /** "8am"-style time for exact bookings, otherwise "Morning" / "Afternoon" / "Evening". */
  when: string;
  name: string;
  jobLabel: string;
  area: string | null;
  travelMinutes: number | null;
}

export interface JobDay { date: string; label: string; jobs: JobRow[] }

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Booked jobs from today to the end of the window, grouped by London day, earliest first. Needs the bookIt feature. */
export async function listJobs(db: Db, eng: Engineer, clock: Clock): Promise<JobDay[]> {
  if (!isFeatureOn(eng, 'bookIt')) return [];
  const days = bookingDays(clock.now()).slice(0, JOBS_DAYS);
  const rows = await withTenant(db, eng.id, (tx) =>
    tx
      .select({ b: bookings, e: enquiries })
      .from(bookings)
      .innerJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
      .where(and(eq(bookings.status, 'booked'), gte(bookings.bookedDate, days[0].value), lte(bookings.bookedDate, days[days.length - 1].value)))
      .orderBy(asc(bookings.startAt), asc(bookings.createdAt)),
  );
  return days
    .map<JobDay>((d, i) => ({
      date: d.value,
      label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayLabel(d.value),
      jobs: rows
        .filter((r) => r.b.bookedDate === d.value)
        .map<JobRow>(({ b, e }) => {
          const jobLabel = inboxLabel(e.jobType, e.source);
          return {
            bookingId: b.id,
            enquiryId: e.id,
            when: cap(slotWord(b.slot, b.exactTime)),
            name: e.customerName ?? jobLabel,
            jobLabel,
            area: e.outcode ? `${e.outcode}${e.areaName ? ` ${e.areaName}` : ''}` : null,
            travelMinutes: e.travelMinutes,
          };
        }),
    }))
    .filter((d) => d.jobs.length > 0);
}
