/**
 * BS: booking help. For a job being booked: what else is on each day (so Gary can see it before he picks), and the
 * best few days and times – the gap that adds least driving.
 * Drive times are estimates (London speeds, traffic added); good enough to choose a slot, not to promise one.
 */
import { and, gte, inArray, isNull, lte, eq, ne, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, documents, enquiries, type Engineer } from '@/db/schema';
import { bookingDays, dayLabel, slotWord, SLOT_HOURS, type BookingSlot } from '@/domain/booking';
import { gsrFromContent } from '@/domain/gsr';
import { outcodeOf } from '@/domain/postcode';
import { BANK_HOLIDAYS, addDays } from '@/domain/rebook';
import { DEFAULT_TRAFFIC_FACTOR, estimateMinutesAt, isLondon, trafficMinutes, type Point } from '@/domain/route';
import { bestSlot, hhmmOf, type DayStop } from '@/domain/slot-suggest';
import { londonDate, londonParts, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { wholePostcode } from './addresses';
import { isFeatureOn } from './features';
import { pointsFor } from './geo';
import { roundsOf } from './rounds';

export interface DayJob { when: string; name: string; area: string | null; pencilled: boolean; startMin: number }
export interface SuggestedSlot { date: string; label: string; time: string; timeLabel: string; extra: number | null; after: string | null; before: string | null; jobsThatDay: number }

const FULL_POSTCODE = /[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/g;
const postcodeIn = (text: string | null | undefined) => wholePostcode((text ?? '').toUpperCase().match(FULL_POSTCODE)?.pop() ?? '');
const minsOf = (d: Date) => londonParts(d).minutes;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
/** Slot bookings (morning, afternoon…) have no set time: Assumed to take an hour from the start of the slot. */
const SLOT_GUESS = 60;
const HORIZON_DAYS = 183;

interface Row { date: string; startMin: number; endMin: number; slot: BookingSlot; exactTime: string | null; name: string; postcode: string | null; area: string | null; pencilled: boolean }

async function bookedRows(db: Db, eng: Engineer, from: string, to: string, except: string | null): Promise<Row[]> {
  const rows = await withTenant(db, eng.id, (tx) =>
    tx.select({ b: bookings, e: enquiries, d: documents }).from(bookings)
      .leftJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
      .leftJoin(documents, eq(bookings.documentId, documents.id))
      .where(and(inArray(bookings.status, ['booked', 'pencilled']), gte(bookings.bookedDate, from), lte(bookings.bookedDate, to), except ? or(isNull(bookings.enquiryId), ne(bookings.enquiryId, except)) : undefined)),
  );
  return rows.filter((r) => r.e || r.d).map(({ b, e, d }) => {
    const slotWindow = b.slot !== 'exact' ? SLOT_HOURS[b.slot] : null;
    const startMin = slotWindow ? Number(slotWindow.from.slice(0, 2)) * 60 : minsOf(b.startAt);
    const endMin = b.slot === 'allday' ? Number(SLOT_HOURS.allday.to.slice(0, 2)) * 60 : slotWindow ? startMin + SLOT_GUESS : minsOf(b.endAt);
    const address = e ? [e.address, e.postcode].filter(Boolean).join(', ') : (gsrFromContent(d!.content)?.propertyAddress || d!.propertyAddress || '');
    const postcode = e ? wholePostcode(e.postcode ?? '') ?? postcodeIn(e.address) : postcodeIn(address);
    return {
      date: b.bookedDate, startMin, endMin, slot: b.slot, exactTime: b.exactTime, pencilled: b.status === 'pencilled',
      name: e ? e.customerName ?? 'Customer' : d!.customerName, postcode,
      area: e ? (e.outcode ? `${e.outcode}${e.areaName ? ` ${e.areaName}` : ''}` : null) : postcode ? outcodeOf(postcode) : null,
    };
  });
}

/** Everything booked or pencilled in from today for about six months, by date – for "That day" on Book it. */
export async function jobsByDate(db: Db, eng: Engineer, clock: Clock, except: string | null = null): Promise<Record<string, DayJob[]>> {
  if (!isFeatureOn(eng, 'bookIt')) return {};
  const today = londonDate(clock.now());
  const out: Record<string, DayJob[]> = {};
  for (const r of await bookedRows(db, eng, today, addDays(today, HORIZON_DAYS), except)) {
    (out[r.date] ??= []).push({ when: cap(slotWord(r.slot, r.exactTime)), name: r.name, area: r.area, pencilled: r.pencilled, startMin: r.startMin });
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.startMin - b.startMin);
  return out;
}

/**
 * The best few slots over the next two weeks for a job at `postcode` taking `length` minutes. Working days only,
 * not bank holidays or away days, not times already gone today. Least extra driving first, so days build up
 * area by area on their own. `except` leaves out this job's own booking (when moving it).
 */
export async function suggestSlots(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer, input: { postcode: string | null; length: number; except?: string | null }, clock: Clock, count = 3): Promise<SuggestedSlot[]> {
  return (await slotsByDay(db, p, eng, input, clock)).top.slice(0, count);
}

/** The best time on each of the next 14 days (days with no room are missing), and those days best first. */
export async function slotsByDay(db: Db, p: Pick<Providers, 'geo'>, eng: Engineer, input: { postcode: string | null; length: number; except?: string | null }, clock: Clock): Promise<{ top: SuggestedSlot[]; byDate: Record<string, SuggestedSlot> }> {
  if (!isFeatureOn(eng, 'bookIt') || input.length >= 5 * 60) return { top: [], byDate: {} }; // all-day installs: Gary picks the day himself
  const now = clock.now();
  const days = bookingDays(now, 14);
  const today = days[0].value;
  const rows = await bookedRows(db, eng, today, days[days.length - 1].value, input.except ?? null);
  const pc = wholePostcode(input.postcode ?? '');
  const base = wholePostcode(eng.basePostcode) ?? eng.basePostcode;
  const pts = await pointsFor(db, p, [base, ...(pc ? [pc] : []), ...rows.flatMap((r) => (r.postcode ? [r.postcode] : []))]);
  const at = pc ? pts.get(pc) ?? null : null;
  const home = pts.get(base) ?? null;
  const london = isLondon(pc ?? base);
  const traffic = roundsOf(eng).trafficFactor ?? DEFAULT_TRAFFIC_FACTOR;
  const minutes = (a: Point, b: Point) => trafficMinutes(estimateMinutesAt(a, b, london), london, traffic);
  const workdays = eng.settings.workdays ?? [1, 2, 3, 4, 5];
  const away = eng.settings.away?.until ?? null;

  const out: SuggestedSlot[] = [];
  for (const d of days) {
    if (!workdays.includes(weekday(d.value)) || BANK_HOLIDAYS.includes(d.value) || (away && d.value < away)) continue;
    const dayRows = rows.filter((r) => r.date === d.value);
    if (dayRows.some((r) => r.slot === 'allday')) continue;
    const stops: DayStop[] = dayRows.map((r) => ({ startMin: r.startMin, endMin: r.endMin, point: r.postcode ? pts.get(r.postcode) ?? null : null, name: r.name }));
    const s = bestSlot(home, stops, at, input.length, minutes, { notBefore: d.value === today ? minsOf(now) + 60 : 0 });
    if (!s) continue;
    out.push({ date: d.value, label: d.value === today ? 'Today' : dayLabel(d.value), time: hhmmOf(s.startMin), timeLabel: slotWord('exact', hhmmOf(s.startMin)), extra: s.extra, after: s.after, before: s.before, jobsThatDay: dayRows.length });
  }
  // Busy days that it fits into neatly beat empty days (an empty day "adds" the whole drive there and back).
  const score = (x: SuggestedSlot) => (x.extra ?? 60) + (x.jobsThatDay === 0 ? 10 : 0);
  return { top: [...out].sort((a, b) => score(a) - score(b) || a.date.localeCompare(b.date)), byDate: Object.fromEntries(out.map((x) => [x.date, x])) };
}
