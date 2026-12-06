import { and, asc, eq, gte, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, enquiries, type Engineer } from '@/db/schema';
import { bookingDays, dayLabel, slotWord } from '@/domain/booking';
import type { Clock } from '@/domain/time';
import type { DateRange } from '@/domain/date-range';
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

export interface JobDay { date: string; label: string; later: boolean; jobs: JobRow[] }

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** All booked jobs from today on (or inside `range`, which may be in the past), grouped by London day, earliest first. `later` marks days after this week. Needs the bookIt feature. */
export async function listJobs(db: Db, eng: Engineer, clock: Clock, range?: DateRange | null): Promise<JobDay[]> {
  if (!isFeatureOn(eng, 'bookIt')) return [];
  const week = bookingDays(clock.now(), JOBS_DAYS);
  const today = week[0].value;
  const rows = await withTenant(db, eng.id, (tx) =>
    tx
      .select({ b: bookings, e: enquiries })
      .from(bookings)
      .innerJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
      .where(and(eq(bookings.status, 'booked'), range ? and(gte(bookings.bookedDate, range.from), lte(bookings.bookedDate, range.to)) : gte(bookings.bookedDate, today)))
      .orderBy(asc(bookings.bookedDate), asc(bookings.startAt), asc(bookings.createdAt)),
  );
  const dates = [...new Set(rows.map((r) => r.b.bookedDate))];
  return dates
    .map<JobDay>((date) => ({
      date,
      label: date === today ? 'Today' : date === week[1].value ? 'Tomorrow' : dayLabel(date),
      later: date > week[week.length - 1].value,
      jobs: rows
        .filter((r) => r.b.bookedDate === date)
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
