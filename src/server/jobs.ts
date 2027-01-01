import { and, asc, eq, gte, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, documents, enquiries, type Engineer } from '@/db/schema';
import { bookingDays, dayLabel, slotWord, type BookingSlot } from '@/domain/booking';
import { dueDate, gsrFromContent, nextDue } from '@/domain/gsr';
import { confirmMonth } from '@/domain/rebook';
import type { Clock } from '@/domain/time';
import type { DateRange } from '@/domain/date-range';
import { isFeatureOn } from './features';
import { inboxLabel } from './inbox';
import { rebookOn } from './rebook';
import { onMyWayOn } from './onmyway';
import { planDay } from '@/domain/day-plan';
import { outcodeOf } from '@/domain/postcode';
import { outcodeOf as outcodeIn } from '@/domain/rounds';
import type { Providers } from '@/providers';
import { propertiesWord } from '@/domain/visit';
import { landlordVisitsOn } from './visit';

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
  /** C6: for the day plan. */
  outcode: string | null;
  slot: BookingSlot;
  time: string | null;
  /** C7: "4 properties" when several of a landlord's properties are on one visit; otherwise empty. */
  many?: string | null;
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
  const several = landlordVisitsOn(eng);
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
              bookingId: b.id, enquiryId: null, href: `/inbox/visit/${b.id}`, pencilled, dueBy,
              when: cap(slotWord(b.slot, b.exactTime)),
              name: d!.customerName,
              // N4: a visit, not last year's record. "Pencilled in" until the customer says YES.
              jobLabel: `${d!.type === 'gas_safety_record' ? 'Gas safety check' : 'Boiler service'} – ${pencilled ? `pencilled in, confirm by text in ${confirmMonth(b.bookedDate, d!.type === 'gas_safety_record' && r?.checkDate ? nextDue(r.checkDate) : null)}` : 'booked'}`,
              area: (r?.propertyAddress || d!.propertyAddress || '').trim() || null,
              travelMinutes: null,
              canOnMyWay: false,
              onMyWayAt: null,
              outcode: outcodeIn((r?.propertyAddress || d!.propertyAddress || '')), slot: b.slot, time: b.exactTime,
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
            outcode: e.outcode, slot: b.slot, time: b.exactTime,
            // C7: "4 properties" when several of a landlord's are on one visit.
            many: several ? propertiesWord(b.extraProperties.length + 1) : null,
          };
        }),
    }))
    .filter((d) => d.jobs.length > 0);
}

export interface TodayPlan {
  /** Today's jobs in the order booked, and in the suggested order. */
  jobs: JobRow[];
  suggested: JobRow[];
  totalMinutes: number;
  changed: boolean;
  /** False when some job has no known area, so the total is a minimum. */
  complete: boolean;
}

/** C6: today's jobs in a driving-friendly order. Null when the dayPlan feature is off, or nothing worth planning (fewer than two jobs). */
export async function planToday(db: Db, p: Pick<Providers, 'travel'>, eng: Engineer, clock: Clock): Promise<TodayPlan | null> {
  if (!isFeatureOn(eng, 'dayPlan')) return null;
  const today = bookingDays(clock.now(), 1)[0].value;
  const day = (await listJobs(db, eng, clock)).find((d) => d.date === today);
  if (!day || day.jobs.length < 2) return null;
  const base = outcodeOf(eng.basePostcode);
  // All-day jobs aren't slot-based: they stay where they are.
  const stops = day.jobs.map((j) => ({ id: j.bookingId, outcode: j.outcode, slot: j.slot === 'allday' ? ('exact' as const) : j.slot, time: j.time }));
  const places = [...new Set([base, ...stops.flatMap((s) => (s.outcode ? [s.outcode] : []))])];
  const grid = new Map<string, number | null>();
  for (const a of places) for (const b of places) if (a !== b) grid.set(`${a}>${b}`, await p.travel.minutesBetween(a, b));
  const plan = planDay(base, stops, (a, b) => (a === b ? 5 : (grid.get(`${a}>${b}`) ?? null)));
  const byId = new Map(day.jobs.map((j) => [j.bookingId, j]));
  return { jobs: day.jobs, suggested: plan.order.map((id) => byId.get(id)!), totalMinutes: plan.totalMinutes, changed: plan.changed, complete: plan.complete };
}
