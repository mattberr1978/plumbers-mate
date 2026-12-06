import { and, asc, eq, gte, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, documents, enquiries, type Engineer } from '@/db/schema';
import { bookingDays, dayLabel, slotWord } from '@/domain/booking';
import { dueDate, gsrFromContent, nextDue } from '@/domain/gsr';
import { confirmMonth } from '@/domain/rebook';
import type { Clock } from '@/domain/time';
import type { DateRange } from '@/domain/date-range';
import { isFeatureOn } from './features';
import { inboxLabel } from './inbox';
import { rebookOn } from './rebook';
import { onMyWayOn } from './onmyway';

/** Assumed: "this week" means today and the next 6 days. */
export const JOBS_DAYS = 7;

export interface JobRow {
  bookingId: string;
  /** Empty for next year's visits pencilled in from a record (B4). */
  enquiryId: string | null;
  /** Where tapping the job goes: the enquiry, or the record it was pencilled in from. */
  href: string;
  /** B4: not confirmed by the customer yet – shown dashed, and Gary can move or remove it. */
  pencilled: boolean;
  /** B4: the last day it can move to (the record's due date), if any. */
  dueBy: string | null;
  /** "8am"-style time for exact bookings, otherwise "Morning" / "Afternoon" / "Evening". */
  when: string;
  name: string;
  jobLabel: string;
  area: string | null;
  travelMinutes: number | null;
  /** C4: show the On my way button (feature on, a confirmed job today). */
  canOnMyWay: boolean;
  /** C4: when the On my way text went out. */
  onMyWayAt: Date | null;
}

export interface JobDay { date: string; label: string; later: boolean; jobs: JobRow[] }

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * All booked jobs from today on (or inside `range`, which may be in the past), grouped by London day, earliest first.
 * `later` marks days after this week. Needs the bookIt feature.
 * With `pencilled`, next year's visits pencilled in from records instead (B4) – not confirmed yet, so listed on their own.
 */
export async function listJobs(db: Db, eng: Engineer, clock: Clock, opts: { pencilled?: boolean; range?: DateRange | null } = {}): Promise<JobDay[]> {
  const range = opts.range ?? null;
  if (!isFeatureOn(eng, 'bookIt')) return [];
  const rebook = rebookOn(eng);
  const onMyWay = onMyWayOn(eng);
  if (opts.pencilled && !rebook) return [];
  const week = bookingDays(clock.now(), JOBS_DAYS);
  const today = week[0].value;
  const all = await withTenant(db, eng.id, (tx) =>
    tx
      .select({ b: bookings, e: enquiries, d: documents })
      .from(bookings)
      .leftJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
      .leftJoin(documents, eq(bookings.documentId, documents.id))
      .where(and(eq(bookings.status, opts.pencilled ? 'pencilled' : 'booked'), range ? and(gte(bookings.bookedDate, range.from), lte(bookings.bookedDate, range.to)) : gte(bookings.bookedDate, today)))
      .orderBy(asc(bookings.bookedDate), asc(bookings.startAt), asc(bookings.createdAt)),
  );
  const rows = all.filter((r) => r.e || (rebook && r.d));
  const dates = [...new Set(rows.map((r) => r.b.bookedDate))];
  return dates
    .map<JobDay>((date) => ({
      date,
      label: date === today ? 'Today' : date === week[1].value ? 'Tomorrow' : dayLabel(date),
      later: date > week[week.length - 1].value,
      jobs: rows
        .filter((r) => r.b.bookedDate === date)
        .map<JobRow>(({ b, e, d }) => {
          if (!e) {
            const r = gsrFromContent(d!.content);
            const dueBy = r ? dueDate(r) : null;
            // The confirm text goes with the due reminder: gas safety records 30 days before the 12-month date, services 30 days before the visit.
            const pencilled = b.status === 'pencilled';
            return {
              bookingId: b.id, enquiryId: null, href: `/inbox/documents/${d!.id}`, pencilled, dueBy,
              when: cap(slotWord(b.slot, b.exactTime)),
              name: d!.customerName,
              jobLabel: pencilled ? `Next service – confirm by text in ${confirmMonth(b.bookedDate, d!.type === 'gas_safety_record' && r?.checkDate ? nextDue(r.checkDate) : null)}` : 'Next service – confirmed',
              area: (r?.propertyAddress || d!.propertyAddress || '').trim() || null,
              travelMinutes: null,
              canOnMyWay: false,
              onMyWayAt: null,
            };
          }
          const jobLabel = inboxLabel(e.jobType, e.source);
          return {
            bookingId: b.id,
            enquiryId: e.id,
            href: `/inbox/${e.id}`,
            pencilled: false,
            dueBy: null,
            when: cap(slotWord(b.slot, b.exactTime)),
            name: e.customerName ?? jobLabel,
            jobLabel,
            area: e.outcode ? `${e.outcode}${e.areaName ? ` ${e.areaName}` : ''}` : null,
            travelMinutes: e.travelMinutes,
            canOnMyWay: onMyWay && date === today && b.status === 'booked',
            onMyWayAt: b.onMyWayAt,
          };
        }),
    }))
    .filter((d) => d.jobs.length > 0);
}
