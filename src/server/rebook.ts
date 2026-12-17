/**
 * B4: next year's visit pencilled in automatically when Gary sends a gas safety or boiler service record.
 * The booking comes from the record (no enquiry). The customer confirms it by replying YES to the due reminder
 * (R4), or replies CHANGE and it lands in the inbox for a call back.
 */
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant, type Tx } from '@/db/client';
import { bookings, certReminders, documents, enquiries, messages, type Booking, type Engineer } from '@/db/schema';
import { bookingWindow, dayLabel, slotWord } from '@/domain/booking';
import { dueDate, gsrFromContent, recordProblems } from '@/domain/gsr';
import { addDays, pencilDate, pencilTime, pencilledLong, pencilledShort, pickFreeDay } from '@/domain/rebook';
import { normalisePhone } from '@/domain/phone';
import { outcodeOf, planVisit, visitWindow, type RecordKind } from '@/domain/rounds';
import type { Clock } from '@/domain/time';
import { londonDate, londonParts } from '@/domain/time';
import type { Providers } from '@/providers';
import { isFeatureOn } from './features';
import { roundsOf } from './rounds';
import { isOptedOut, recordOutbound } from './enquiries';
import { render } from './templates';

const RECORD_TYPES = ['gas_safety_record', 'service_record'];
/** How far ahead Gary can move a pencilled-in visit (a little over a year). */
const MOVE_AHEAD_DAYS = 400;

export const rebookOn = (eng: Engineer) =>
  isFeatureOn(eng, 'autoRebook') && isFeatureOn(eng, 'bookIt') && isFeatureOn(eng, 'certificates') && isFeatureOn(eng, 'paperwork');

const sameAddress = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** The date the next visit must not go past: a landlord's legal anniversary, or the date Gary chose on other records. */
function dueByOf(content: Record<string, unknown>): string | null {
  const r = gsrFromContent(content);
  return r ? dueDate(r) : null;
}

/**
 * After a record is sent: pencil in next year's visit for the same property. Safe to call again (returns the one
 * already there). One per property: a newer record replaces an older pencilled-in visit; a confirmed one is kept.
 */
export async function pencilInNextVisit(db: Db, eng: Engineer, documentId: string, clock: Clock): Promise<Booking | null> {
  if (!rebookOn(eng)) return null;
  const [doc] = await withTenant(db, eng.id, (tx) => tx.select().from(documents).where(eq(documents.id, documentId)));
  const r = doc && RECORD_TYPES.includes(doc.type) ? gsrFromContent(doc.content) : null;
  if (!doc || !r || (doc.status !== 'sent' && doc.status !== 'paid') || recordProblems(r).length) return null;
  const address = r.propertyAddress.trim();
  if (!address) return null;
  const today = londonDate(clock.now());
  const now = clock.now();

  return withTenant(db, eng.id, async (tx) => {
    const auto = await tx.select({ b: bookings, d: documents }).from(bookings).innerJoin(documents, eq(bookings.documentId, documents.id))
      .where(inArray(bookings.status, ['pencilled', 'booked']));
    const mine = auto.find((x) => x.b.documentId === documentId);
    if (mine) return mine.b;
    const here = auto.filter((x) => sameAddress(x.d.propertyAddress, address) && x.b.bookedDate >= today);
    if (here.some((x) => x.b.status === 'booked')) return null; // the customer already confirmed next year's visit
    for (const x of here) await tx.update(bookings).set({ status: 'cancelled', updatedAt: now }).where(eq(bookings.id, x.b.id));

    const planned = roundsOn(eng) ? await onTheRound(tx, eng, doc, r.checkDate, dueDate(r), address, auto.filter((x) => !here.includes(x)), today) : null;
    if (planned) {
      const { start, end } = bookingWindow(planned.date, 'exact', 'service_cert', planned.time);
      const [row] = await tx.insert(bookings).values({
        engineerId: eng.id, enquiryId: null, documentId, status: 'pencilled', bookedDate: planned.date, slot: 'exact', exactTime: planned.time, startAt: start, endAt: end, createdAt: now, updatedAt: now,
      }).returning();
      return row;
    }

    const time = pencilTime(doc.createdAt);
    const target = pencilDate(r.checkDate, dueDate(r));
    const taken = await tx.select().from(bookings)
      .where(and(inArray(bookings.status, ['pencilled', 'booked']), gte(bookings.bookedDate, addDays(target, -6)), lte(bookings.bookedDate, target)));
    const isFree = (date: string) => {
      const { start, end } = bookingWindow(date, 'exact', 'service_cert', time);
      return !taken.some((b) => b.bookedDate === date && b.startAt < end && b.endAt > start);
    };
    const date = pickFreeDay(target, isFree);
    const { start, end } = bookingWindow(date, 'exact', 'service_cert', time);
    const [row] = await tx.insert(bookings).values({
      engineerId: eng.id, enquiryId: null, documentId, status: 'pencilled', bookedDate: date, slot: 'exact', exactTime: time, startAt: start, endAt: end, createdAt: now, updatedAt: now,
    }).returning();
    return row;
  });
}

/** Days build up organically when the feature is on: next to visits already in the same district. */
const roundsOn = (eng: Engineer) => isFeatureOn(eng, 'serviceRounds');

const hhmm = (d: Date) => { const m = londonParts(d).minutes; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const samePhone = (a: string | null, b: string | null) => {
  const x = a ? normalisePhone(a) : null;
  return !!x && x === (b ? normalisePhone(b) : null);
};

/**
 * The day and time for next year's visit – a day that already has a visit in the same district – or null to use the B4 rule. `others` are the visits from
 * other records still in the diary (a landlord's other properties are batched onto the same day).
 */
async function onTheRound(
  tx: Tx, eng: Engineer, doc: typeof documents.$inferSelect,
  checkDate: string, dueBy: string | null, address: string, others: { b: Booking; d: typeof documents.$inferSelect }[], today: string,
): Promise<{ date: string; time: string } | null> {
  const kind = doc.type as RecordKind;
  const win = visitWindow(kind, checkDate, dueBy);
  const rows = await tx.select({ b: bookings, d: documents.propertyAddress, e: enquiries.postcode, ea: enquiries.address }).from(bookings)
    .leftJoin(documents, eq(bookings.documentId, documents.id))
    .leftJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
    .where(and(inArray(bookings.status, ['pencilled', 'booked']), gte(bookings.bookedDate, win.earliest), lte(bookings.bookedDate, win.latest)));
  const taken = rows.map(({ b }) => ({ date: b.bookedDate, time: hhmm(b.startAt), minutes: Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60000) }));
  const inDiary = rows.map((x) => ({ date: x.b.bookedDate, outcode: outcodeOf([x.d, x.ea, x.e].filter(Boolean).join(' ')) }));
  const sameLandlord = others.filter((x) => samePhone(x.d.customerPhone, doc.customerPhone)).map((x) => ({ date: x.b.bookedDate }));
  const s = eng.settings;
  return planVisit(roundsOf(eng), {
    kind, checkDate, dueBy, outcode: outcodeOf(address), workdays: s.workdays, away: s.away?.until ?? null, taken, inDiary, sameLandlord, from: addDays(today, 1),
  });
}

async function liveFor(db: Db, engId: string, documentId: string): Promise<Booking | null> {
  const [b] = await withTenant(db, engId, (tx) =>
    tx.select().from(bookings).where(and(eq(bookings.documentId, documentId), inArray(bookings.status, ['pencilled', 'booked']))).limit(1),
  );
  return b ?? null;
}

/** For the record summary: "Tue 9 Nov 2027, 3pm" and whether the customer has confirmed. */
export async function pencilledFor(db: Db, eng: Engineer, documentId: string): Promise<{ text: string; status: 'pencilled' | 'booked' } | null> {
  if (!rebookOn(eng)) return null;
  const b = await liveFor(db, eng.id, documentId);
  return b ? { text: pencilledLong(b.bookedDate, b.exactTime ?? '09:00'), status: b.status === 'booked' ? 'booked' : 'pencilled' } : null;
}

/** The words for the reminder text, if this record has a visit pencilled in: "Tue 9 Nov at 3pm". */
export async function pencilledWhen(db: Db, eng: Engineer, documentId: string): Promise<string | null> {
  if (!rebookOn(eng)) return null;
  const b = await liveFor(db, eng.id, documentId);
  return b && b.status === 'pencilled' ? pencilledShort(b.bookedDate, b.exactTime ?? '09:00') : null;
}

async function pencilled(db: Db, eng: Engineer, bookingId: string) {
  if (!rebookOn(eng)) throw new Error('Pencilled-in visits are switched off');
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) throw new Error('Visit not found');
  const [row] = await withTenant(db, eng.id, (tx) =>
    tx.select({ b: bookings, d: documents }).from(bookings).innerJoin(documents, eq(bookings.documentId, documents.id)).where(and(eq(bookings.id, bookingId), eq(bookings.status, 'pencilled'))),
  );
  if (!row) throw new Error('Visit not found');
  return row;
}

/** Gary moves a pencilled-in visit to another day, same time. Never after the record is due. */
export async function movePencilled(db: Db, eng: Engineer, bookingId: string, date: string, clock: Clock): Promise<Booking> {
  const { b, d } = await pencilled(db, eng, bookingId);
  const today = londonDate(clock.now());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || date > addDays(today, MOVE_AHEAD_DAYS)) throw new Error('Pick a day from today to about a year ahead');
  const dueBy = dueByOf(d.content);
  if (dueBy && date > dueBy) throw new Error(`That’s after it is due (${dayLabel(dueBy)} ${dueBy.slice(0, 4)}) – pick an earlier day`);
  const { start, end } = bookingWindow(date, 'exact', 'service_cert', b.exactTime ?? '09:00');
  const [row] = await withTenant(db, eng.id, (tx) =>
    tx.update(bookings).set({ bookedDate: date, startAt: start, endAt: end, updatedAt: clock.now() }).where(eq(bookings.id, b.id)).returning(),
  );
  return row;
}

/** Gary takes a pencilled-in visit out of his diary. Nothing is sent to the customer. */
export async function removePencilled(db: Db, eng: Engineer, bookingId: string): Promise<void> {
  const { b } = await pencilled(db, eng, bookingId);
  await withTenant(db, eng.id, (tx) => tx.update(bookings).set({ status: 'cancelled', updatedAt: new Date() }).where(eq(bookings.id, b.id)));
}

type Reminder = typeof certReminders.$inferSelect;

/** The pencilled-in visit a reminder asked about, if it is still pencilled in. */
export async function pencilledForReminder(db: Db, eng: Engineer, rem: Reminder): Promise<Booking | null> {
  if (!rebookOn(eng)) return null;
  const b = await liveFor(db, eng.id, rem.documentId);
  return b && b.status === 'pencilled' ? b : null;
}

/** They replied YES: the pencilled-in visit is booked, and they get the usual confirmation text. */
export async function confirmPencilled(db: Db, p: Providers, eng: Engineer, rem: Reminder, b: Booking, from: string, body: string, sid: string, clock: Clock): Promise<void> {
  const now = clock.now();
  await withTenant(db, eng.id, async (tx) => {
    await tx.update(bookings).set({ status: 'booked', updatedAt: now }).where(eq(bookings.id, b.id));
    await tx.update(certReminders).set({ status: 'replied' }).where(eq(certReminders.id, rem.id));
    await tx.insert(messages).values({ engineerId: eng.id, direction: 'in', kind: 'customer_reply', toNumber: eng.businessNumber, fromNumber: from, body, providerSid: sid, createdAt: now });
  });
  if (await isOptedOut(db, eng.id, from)) return;
  const text = render(eng, 'bookingConfirm', { day: dayLabel(b.bookedDate), slot: slotWord(b.slot, b.exactTime) });
  try {
    const { sid: out } = await p.messenger.send({ from: eng.businessNumber, to: from, body: text });
    await recordOutbound(db, eng, null, 'booking_confirm', from, text, out);
  } catch (e) {
    console.error('Confirming a pencilled-in visit failed:', (e as Error).message);
  }
}

/** They replied CHANGE: the inbox enquiry says what it is about so Gary rings them. The visit stays pencilled in. */
export async function linkChangeToEnquiry(db: Db, eng: Engineer, rem: Reminder, b: Booking, enquiryId: string): Promise<void> {
  const when = pencilledShort(b.bookedDate, b.exactTime ?? '09:00');
  await withTenant(db, eng.id, async (tx) => {
    await tx.update(certReminders).set({ status: 'replied', enquiryId }).where(eq(certReminders.id, rem.id));
    await tx.update(enquiries).set({ address: rem.propertyAddress, jobType: 'service_cert', summary: `Wants to change the pencilled-in visit on ${when} – call them back` }).where(eq(enquiries.id, enquiryId));
  });
}

export interface ServiceDue { documentId: string; phone: string | null; address: string; date: string; when: string }

/** Boiler service records with a visit still pencilled in on or after `from` (for their confirm text). */
export async function pencilledServices(db: Db, eng: Engineer, from: string): Promise<ServiceDue[]> {
  if (!rebookOn(eng)) return [];
  const rows = await withTenant(db, eng.id, (tx) =>
    tx.select({ b: bookings, d: documents }).from(bookings).innerJoin(documents, eq(bookings.documentId, documents.id))
      .where(and(eq(bookings.status, 'pencilled'), eq(documents.type, 'service_record'), gte(bookings.bookedDate, from))),
  );
  return rows.map(({ b, d }) => {
    const r = gsrFromContent(d.content);
    return { documentId: d.id, phone: d.customerPhone, address: (r?.propertyAddress ?? d.propertyAddress ?? '').trim(), date: b.bookedDate, when: pencilledShort(b.bookedDate, b.exactTime ?? '09:00') };
  });
}
