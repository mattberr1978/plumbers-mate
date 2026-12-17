/**
 * SR2: offer the pencilled slot by text. Runs from the daily reminder job (runCertReminders) and the text-reply
 * handler (sms.ts). Words and timings live in src/domain/round-offer.ts.
 *
 * - About 5 weeks before a pencilled visit, the customer gets one offer text (a landlord gets one
 *   text for all their properties that day). Each reminder row is claimed before the text goes, so it only goes once.
 * - No reply after 4 days → one nudge. 4 more days → "Not answered" on the Jobs tab.
 * - YES books it. OTHER offers two more days with room (days already near them first). 1 or 2 books that day. CALL, or
 *   anything else while choosing, lands in the inbox for Gary to ring them.
 */
import { and, asc, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, certReminders, documents, enquiries, messages, type Booking, type Engineer } from '@/db/schema';
import { bookingWindow, dayLabel } from '@/domain/booking';
import { dueDate as dueDateOf, gsrFromContent } from '@/domain/gsr';
import { addDays, BANK_HOLIDAYS } from '@/domain/rebook';
import { REPLY_WINDOW_DAYS, isYes } from '@/domain/reminders';
import {
  NUDGE_AFTER_DAYS, OFFER_DAYS, UNANSWERED_AFTER_DAYS, addressList, choiceNumber, choicesText, firstLine, isCall, isOther, nudgeText, offerText, windowWords,
} from '@/domain/round-offer';
import { VISIT_MINUTES, nearbyDays, nextFreeTime, outcodeOf, visitWindow, type RecordKind, type Taken } from '@/domain/rounds';
import { normalisePhone, phoneKind, storedPhone } from '@/domain/phone';
import type { Clock } from '@/domain/time';
import { formatHour, londonDate, londonParts } from '@/domain/time';
import type { Providers } from '@/providers';
import { createOrAttachEnquiry, isOptedOut, recordOutbound } from './enquiries';
import { isFeatureOn } from './features';
import { applyReading } from './reading';
import { rebookOn } from './rebook';
import { roundsOf } from './rounds';
import { render } from './templates';

const DAY_MS = 86_400_000;
const RECORD_TYPES: RecordKind[] = ['gas_safety_record', 'service_record'];
const OPEN = ['offered', 'choosing', 'unanswered'] as const;

/** Offers go out for every pencilled visit when day planning is on (no service-day areas needed since 16 Dec 2026). */
export const roundOffersOn = (eng: Engineer) => isFeatureOn(eng, 'serviceRounds') && rebookOn(eng);
const answeringOn = roundOffersOn;

type Reminder = typeof certReminders.$inferSelect;
type Doc = typeof documents.$inferSelect;
interface Visit { b: Booking; d: Doc; address: string; phone: string | null }

const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const hhmm = (d: Date) => { const m = londonParts(d).minutes; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const timeOf = (b: Booking) => b.exactTime ?? hhmm(b.startAt);
const addressOf = (d: Doc) => (gsrFromContent(d.content)?.propertyAddress ?? d.propertyAddress ?? '').trim();
const FULL_POSTCODE = /[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/g;

/** "Lee" from the postcode finder, or the outcode ("SE12") if it doesn't know. */
async function areaName(p: Providers, address: string): Promise<string> {
  const pc = address.toUpperCase().match(FULL_POSTCODE)?.pop() ?? null;
  const name = pc ? (await p.postcodes.lookup(pc).catch(() => null))?.areaName : null;
  return name || outcodeOf(address) || 'your area';
}

/** A landlord's properties on the same day share a key (and so one text). */
const groupKeyOf = (v: Visit) => `${(v.phone && normalisePhone(v.phone)) || `doc:${v.d.id}`}|${v.b.bookedDate}`;

async function send(db: Db, p: Providers, eng: Engineer, to: string, body: string, kind: 'cert_reminder' | 'booking_confirm', what: string): Promise<boolean> {
  try {
    const { sid } = await p.messenger.send({ from: eng.businessNumber, to, body });
    await recordOutbound(db, eng, null, kind, to, body, sid);
    return true;
  } catch (e) {
    console.error(`${what} failed:`, (e as Error).message);
    return false;
  }
}

/** Daily: offer each pencilled round visit 35 days (or fewer) ahead, once. Returns texts sent. */
export async function sendRoundOffers(db: Db, p: Providers, eng: Engineer, clock: Clock): Promise<number> {
  if (!roundOffersOn(eng)) return 0;
  const now = clock.now();
  const today = londonDate(now);
  const rows = await withTenant(db, eng.id, async (tx) => ({
    visits: await tx.select({ b: bookings, d: documents }).from(bookings).innerJoin(documents, eq(bookings.documentId, documents.id))
      .where(and(eq(bookings.status, 'pencilled'), inArray(documents.type, RECORD_TYPES), gte(bookings.bookedDate, addDays(today, 1)), lte(bookings.bookedDate, addDays(today, OFFER_DAYS))))
      .orderBy(asc(bookings.startAt)),
    done: (await tx.select({ id: certReminders.documentId }).from(certReminders)).map((r) => r.id),
  }));
  const visits: Visit[] = rows.visits.filter((x) => !rows.done.includes(x.d.id)).map((x) => ({ ...x, address: addressOf(x.d), phone: x.d.customerPhone }));
  // A landlord's visits on the same day share one text.
  const groups = new Map<string, Visit[]>();
  for (const v of visits) {
    const key = groupKeyOf(v);
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }

  let sent = 0;
  for (const [key, group] of groups) if (await offerGroup(db, p, eng, key, group, now)) sent++;
  return sent;
}

/** Claim the reminder rows for one text's visits (so it only ever goes once), then send the offer. True if a text went. */
async function offerGroup(db: Db, p: Providers, eng: Engineer, key: string, group: Visit[], now: Date): Promise<boolean> {
  const phone = group[0].phone ? storedPhone(group[0].phone) : null;
  const claimed = await withTenant(db, eng.id, (tx) =>
    tx.insert(certReminders).values(group.map((v) => {
      const r = gsrFromContent(v.d.content);
      return {
        engineerId: eng.id, documentId: v.d.id, phone: phone ?? v.phone ?? '', propertyAddress: v.address,
        dueDate: (v.d.type === 'gas_safety_record' && r ? dueDateOf(r) : null) ?? v.b.bookedDate, status: 'skipped' as const, sentAt: now, groupKey: key,
      };
    })).onConflictDoNothing().returning(),
  );
  if (!claimed.length || !phone || phoneKind(phone) !== 'mobile' || (await isOptedOut(db, eng.id, phone))) return false;
  const mine = group.filter((v) => claimed.some((c) => c.documentId === v.d.id));
  const first = eng.branding.ownerFirstName || eng.businessName;
  const body = offerText({
    business: eng.businessName, first, area: await areaName(p, mine[0].address), date: mine[0].b.bookedDate, time: timeOf(mine[0].b),
    addresses: mine.map((v) => firstLine(v.address)), gasSafety: mine.every((v) => v.d.type === 'gas_safety_record'),
  });
  if (!(await send(db, p, eng, phone, body, 'cert_reminder', 'Round offer'))) return false;
  await withTenant(db, eng.id, (tx) => tx.update(certReminders).set({ status: 'offered' }).where(inArray(certReminders.id, claimed.map((c) => c.id))));
  return true;
}

/**
 * SR3 "Fill this day": offer one pencilled visit now rather than 5 weeks before. The same landlord's other visits that
 * day, not offered yet, go in the same text. True if a text went.
 */
export async function offerVisitNow(db: Db, p: Providers, eng: Engineer, bookingId: string, clock: Clock): Promise<boolean> {
  if (!roundOffersOn(eng)) return false;
  const now = clock.now();
  const rows = await withTenant(db, eng.id, async (tx) => {
    const [me] = await tx.select({ b: bookings, d: documents }).from(bookings).innerJoin(documents, eq(bookings.documentId, documents.id))
      .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'pencilled'), inArray(documents.type, RECORD_TYPES)));
    if (!me || me.b.bookedDate <= londonDate(now)) return null;
    const sameDay = await tx.select({ b: bookings, d: documents }).from(bookings).innerJoin(documents, eq(bookings.documentId, documents.id))
      .where(and(eq(bookings.status, 'pencilled'), eq(bookings.bookedDate, me.b.bookedDate), inArray(documents.type, RECORD_TYPES))).orderBy(asc(bookings.startAt));
    const done = (await tx.select({ id: certReminders.documentId }).from(certReminders)).map((r) => r.id);
    return { me, sameDay: sameDay.filter((x) => !done.includes(x.d.id)) };
  });
  if (!rows || !rows.sameDay.some((x) => x.b.id === bookingId)) return false;
  const visits: Visit[] = rows.sameDay.map((x) => ({ ...x, address: addressOf(x.d), phone: x.d.customerPhone }));
  const key = groupKeyOf(visits.find((v) => v.b.id === bookingId)!);
  return offerGroup(db, p, eng, key, visits.filter((v) => groupKeyOf(v) === key), now);
}

/** Daily: one nudge 4 days after an unanswered offer; 4 days after that it goes on the "Not answered" list. */
export async function nudgeRoundOffers(db: Db, p: Providers, eng: Engineer, clock: Clock): Promise<{ nudged: number; unanswered: number }> {
  if (!answeringOn(eng)) return { nudged: 0, unanswered: 0 };
  const now = clock.now();
  const gone = await withTenant(db, eng.id, (tx) =>
    tx.update(certReminders).set({ status: 'unanswered' })
      .where(and(eq(certReminders.status, 'offered'), lte(certReminders.nudgedAt, new Date(now.getTime() - UNANSWERED_AFTER_DAYS * DAY_MS)))).returning(),
  );
  const waiting = await withTenant(db, eng.id, (tx) =>
    tx.select().from(certReminders)
      .where(and(eq(certReminders.status, 'offered'), isNull(certReminders.nudgedAt), lte(certReminders.sentAt, new Date(now.getTime() - NUDGE_AFTER_DAYS * DAY_MS)))),
  );
  let nudged = 0;
  for (const group of groupBy(waiting).values()) {
    const claimed = await withTenant(db, eng.id, (tx) =>
      tx.update(certReminders).set({ nudgedAt: now })
        .where(and(inArray(certReminders.id, group.map((r) => r.id)), isNull(certReminders.nudgedAt), eq(certReminders.status, 'offered'))).returning(),
    );
    if (!claimed.length) continue;
    const visits = await pencilledFor(db, eng, claimed);
    if (!visits.length) {
      // Gary moved or removed the visit himself – nothing to chase.
      await withTenant(db, eng.id, (tx) => tx.update(certReminders).set({ status: 'skipped' }).where(inArray(certReminders.id, claimed.map((r) => r.id))));
      continue;
    }
    const phone = claimed[0].phone;
    if (phoneKind(phone) !== 'mobile' || (await isOptedOut(db, eng.id, phone))) continue;
    const first = eng.branding.ownerFirstName || eng.businessName;
    if (await send(db, p, eng, phone, nudgeText({ business: eng.businessName, first, date: visits[0].bookedDate, time: timeOf(visits[0]) }), 'cert_reminder', 'Round offer nudge')) nudged++;
  }
  return { nudged, unanswered: groupBy(gone).size };
}

function groupBy(rows: Reminder[]): Map<string, Reminder[]> {
  const out = new Map<string, Reminder[]>();
  for (const r of rows) { const k = r.groupKey ?? r.id; out.set(k, [...(out.get(k) ?? []), r]); }
  return out;
}

/** The visits these reminders offered that are still pencilled in, earliest first. */
async function pencilledFor(db: Db, eng: Engineer, rems: Reminder[]): Promise<Booking[]> {
  return withTenant(db, eng.id, (tx) =>
    tx.select().from(bookings).where(and(inArray(bookings.documentId, rems.map((r) => r.documentId)), eq(bookings.status, 'pencilled'))).orderBy(asc(bookings.startAt)),
  );
}

/** Start times for `count` back-to-back visits on `date`, or null if the day hasn't room. */
function place(eng: Engineer, date: string, count: number, taken: Taken[]): string[] | null {
  const times: string[] = [];
  for (let i = 0; i < count; i++) {
    const t = nextFreeTime(roundsOf(eng), date, [...taken, ...times.map((time) => ({ date, time, minutes: VISIT_MINUTES }))]);
    if (!t) return null;
    times.push(t);
  }
  return times;
}

/**
 * Two other days for the visits, inside every visit's window, with room for all of them (not the day already
 * offered): days already with a visit in the same district first, then the nearest working days to the one offered.
 */
async function otherDays(db: Db, eng: Engineer, visits: Booking[], today: string): Promise<{ date: string; time: string }[]> {
  const docs = await withTenant(db, eng.id, (tx) => tx.select().from(documents).where(inArray(documents.id, visits.map((b) => b.documentId!))));
  const win = { earliest: addDays(today, 1), latest: '9999-12-31' };
  for (const d of docs) {
    const r = gsrFromContent(d.content);
    if (!r) return [];
    const w = visitWindow(d.type as RecordKind, r.checkDate, dueDateOf(r));
    if (w.earliest > win.earliest) win.earliest = w.earliest;
    if (w.latest < win.latest) win.latest = w.latest;
  }
  if (win.earliest > win.latest) return [];
  const s = eng.settings;
  const away = s.away?.until ?? null;
  const diaryRows = await withTenant(db, eng.id, (tx) =>
    tx.select({ b: bookings, d: documents.propertyAddress, e: enquiries.postcode }).from(bookings)
      .leftJoin(documents, eq(bookings.documentId, documents.id)).leftJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
      .where(and(inArray(bookings.status, ['pencilled', 'booked']), gte(bookings.bookedDate, win.earliest), lte(bookings.bookedDate, win.latest))),
  );
  const inDiary = diaryRows.map((x) => x.b);
  const oc = docs.map((d) => outcodeOf(addressOf(d))).find(Boolean) ?? null;
  const near = oc ? nearbyDays(oc, win, diaryRows.map((x) => ({ date: x.b.bookedDate, outcode: outcodeOf(`${x.d ?? ''} ${x.e ?? ''}`) })), s.workdays, away).reverse() : [];
  const offered = visits[0].bookedDate;
  const span = (Date.parse(win.latest) - Date.parse(win.earliest)) / DAY_MS;
  const rest: string[] = [];
  for (let i = 0; i <= Math.min(span, 400); i++) rest.push(addDays(win.earliest, i));
  rest.sort((a, b) => Math.abs(Date.parse(a) - Date.parse(offered)) - Math.abs(Date.parse(b) - Date.parse(offered)) || a.localeCompare(b));
  const canWork = (d: string) => { const w = weekday(d); return w !== 0 && s.workdays.includes(w) && !BANK_HOLIDAYS.includes(d) && !(away && d < away); };
  const days = [...new Set([...near, ...rest.filter(canWork)])];
  const mine = visits.map((b) => b.id);
  const taken = inDiary.filter((b) => !mine.includes(b.id)).map((b) => ({ date: b.bookedDate, time: hhmm(b.startAt), minutes: Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60000) }));
  const out: { date: string; time: string }[] = [];
  for (const date of days) {
    if (visits.some((b) => b.bookedDate === date)) continue;
    const times = place(eng, date, visits.length, taken);
    if (times) out.push({ date, time: times[0] });
    if (out.length === 2) break;
  }
  return out;
}

export type RoundAnswer = 'booked' | 'choices' | 'moved' | 'call';

/**
 * A text came in. If it answers the newest open round offer for that number, deal with it and say what happened;
 * null means it isn't an answer to an offer, so the normal text handling carries on.
 */
export async function answerRoundOffer(db: Db, p: Providers, eng: Engineer, from: string, body: string, sid: string, clock: Clock): Promise<RoundAnswer | null> {
  if (!answeringOn(eng)) return null;
  const now = clock.now();
  const since = new Date(now.getTime() - REPLY_WINDOW_DAYS * DAY_MS);
  const [newest] = await withTenant(db, eng.id, (tx) =>
    tx.select().from(certReminders).where(and(eq(certReminders.phone, from), inArray(certReminders.status, [...OPEN]), gte(certReminders.sentAt, since)))
      .orderBy(desc(certReminders.sentAt)).limit(1),
  );
  if (!newest) return null;
  const choosing = newest.status === 'choosing';
  const yes = !choosing && isYes(body);
  const other = !choosing && isOther(body);
  const pick = choosing ? choiceNumber(body) : null;
  if (!choosing && !yes && !other && !isCall(body)) return null; // an ordinary message

  const rems = newest.groupKey
    ? await withTenant(db, eng.id, (tx) => tx.select().from(certReminders).where(and(eq(certReminders.groupKey, newest.groupKey!), eq(certReminders.status, newest.status))))
    : [newest];
  const visits = await pencilledFor(db, eng, rems);
  const first = eng.branding.ownerFirstName || eng.businessName;
  const today = londonDate(now);

  if (visits.length && yes) {
    await book(db, eng, rems, visits.map((b) => ({ b, date: b.bookedDate, time: timeOf(b) })), from, body, sid, now);
    await confirm(db, p, eng, from, visits[0].bookedDate, timeOf(visits[0]), visits);
    return 'booked';
  }
  if (visits.length && other) {
    const choices = await otherDays(db, eng, visits, today);
    if (choices.length) {
      await withTenant(db, eng.id, async (tx) => {
        await tx.update(certReminders).set({ status: 'choosing', choices }).where(inArray(certReminders.id, rems.map((r) => r.id)));
        await tx.insert(messages).values({ engineerId: eng.id, direction: 'in', kind: 'customer_reply', toNumber: eng.businessNumber, fromNumber: from, body, providerSid: sid, createdAt: now });
      });
      if (!(await isOptedOut(db, eng.id, from))) await send(db, p, eng, from, choicesText({ business: eng.businessName, first, choices }), 'cert_reminder', 'Round choices');
      return 'choices';
    }
  }
  if (visits.length && pick && newest.choices[pick - 1]) {
    const c = newest.choices[pick - 1];
    const ids = visits.map((b) => b.id);
    const inDiary = await withTenant(db, eng.id, (tx) => tx.select().from(bookings).where(and(inArray(bookings.status, ['pencilled', 'booked']), eq(bookings.bookedDate, c.date))));
    const taken = inDiary.filter((b) => !ids.includes(b.id)).map((b) => ({ date: b.bookedDate, time: hhmm(b.startAt), minutes: Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60000) }));
    const times = c.date > today ? place(eng, c.date, visits.length, taken) : null;
    if (times) {
      await book(db, eng, rems, visits.map((b, i) => ({ b, date: c.date, time: times[i] })), from, body, sid, now);
      await confirm(db, p, eng, from, c.date, times[0], visits);
      return 'moved';
    }
  }
  await callBack(db, p, eng, rems, visits, from, body, sid, clock);
  return 'call';
}

/** Book the visits (moving them if the day changed) and close the offer. Nothing goes in the inbox. */
async function book(db: Db, eng: Engineer, rems: Reminder[], moves: { b: Booking; date: string; time: string }[], from: string, body: string, sid: string, now: Date) {
  await withTenant(db, eng.id, async (tx) => {
    for (const m of moves) {
      const { start, end } = bookingWindow(m.date, 'exact', 'service_cert', m.time);
      await tx.update(bookings).set({ status: 'booked', bookedDate: m.date, exactTime: m.time, startAt: start, endAt: end, updatedAt: now }).where(eq(bookings.id, m.b.id));
    }
    await tx.update(certReminders).set({ status: 'replied' }).where(inArray(certReminders.id, rems.map((r) => r.id)));
    await tx.insert(messages).values({ engineerId: eng.id, direction: 'in', kind: 'customer_reply', toNumber: eng.businessNumber, fromNumber: from, body, providerSid: sid, createdAt: now });
  });
}

/** One confirmation (the usual booking text); a landlord's lists the addresses. */
async function confirm(db: Db, p: Providers, eng: Engineer, to: string, date: string, time: string, visits: Booking[]) {
  if (await isOptedOut(db, eng.id, to)) return;
  let slot = windowWords(time);
  if (visits.length > 1) {
    const docs = await withTenant(db, eng.id, (tx) => tx.select().from(documents).where(inArray(documents.id, visits.map((b) => b.documentId!))));
    const lines = visits.map((b) => firstLine(addressOf(docs.find((d) => d.id === b.documentId)!)));
    slot = `from ${formatHour(time)} (${addressList(lines)})`;
  }
  await send(db, p, eng, to, render(eng, 'bookingConfirm', { day: dayLabel(date), slot }), 'booking_confirm', 'Round booking confirmation');
}

/** They want a different day and none fits, or asked Gary to call: an inbox job for a call back. The visit stays pencilled in. */
async function callBack(db: Db, p: Providers, eng: Engineer, rems: Reminder[], visits: Booking[], from: string, body: string, sid: string, clock: Clock) {
  const now = clock.now();
  const { enquiry, created } = await createOrAttachEnquiry(db, eng, { source: 'sms', rawPhone: from, text: body, jobType: 'service_cert' }, clock);
  await withTenant(db, eng.id, (tx) =>
    tx.insert(messages).values({ engineerId: eng.id, enquiryId: enquiry.id, direction: 'in', kind: 'customer_reply', toNumber: eng.businessNumber, fromNumber: from, body, providerSid: sid, createdAt: now }),
  );
  await applyReading(db, p, eng, enquiry.id, clock);
  const when = visits.length ? ` (pencilled in for ${dayLabel(visits[0].bookedDate)} at ${formatHour(timeOf(visits[0]))})` : '';
  await withTenant(db, eng.id, async (tx) => {
    await tx.update(certReminders).set({ status: 'replied', enquiryId: enquiry.id }).where(inArray(certReminders.id, rems.map((r) => r.id)));
    await tx.update(enquiries).set({ address: rems[0].propertyAddress, jobType: 'service_cert', summary: `Wants a different day${when} – call them back` }).where(eq(enquiries.id, enquiry.id));
  });
  if (created && !(await isOptedOut(db, eng.id, from))) {
    await send(db, p, eng, from, choicesText({ business: eng.businessName, first: eng.branding.ownerFirstName || eng.businessName, choices: [] }), 'cert_reminder', 'Round call back');
  }
}
