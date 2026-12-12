import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, certReminders, documents, engineers, enquiries, type Engineer } from '@/db/schema';
import { dayLabel } from '@/domain/booking';
import { windowWords } from '@/domain/round-offer';
import { gsrFromContent, longDate, nextDue } from '@/domain/gsr';
import { DUE_SOON_DAYS, REMIND_DAYS, REPLY_WINDOW_DAYS, daysUntil, pencilledReminderText, reminderText } from '@/domain/reminders';
import { phoneKind, storedPhone } from '@/domain/phone';
import type { Clock } from '@/domain/time';
import { londonDate } from '@/domain/time';
import type { Providers } from '@/providers';
import { createOrAttachEnquiry, isOptedOut, recordOutbound } from './enquiries';
import { isFeatureOn } from './features';
import { pencilledServices, pencilledWhen, rebookOn } from './rebook';
import { nudgeRoundOffers, sendRoundOffers } from './round-offers';

export const remindersOn = (eng: Engineer) => isFeatureOn(eng, 'certReminders') && isFeatureOn(eng, 'certificates') && isFeatureOn(eng, 'paperwork');

export interface DueRecord {
  documentId: string;
  name: string;
  phone: string | null;
  address: string;
  dueDate: string;
  days: number;
  /** Reminder text already sent. */
  reminded: boolean;
  /** They replied YES. */
  asked: boolean;
  enquiryId: string | null;
  /** Gas safety record, or (SR2, service days on) a boiler service with next year's visit in the diary. */
  kind: 'gas_safety_record' | 'service_record';
  /** SR2 (service days on): where the round offer has got to; null otherwise. */
  state: 'offered' | 'booked' | 'choosing' | 'unanswered' | null;
  /** SR2: the day offered, "Tue 11 Jan 9–11am", while the offer is open. */
  offered: string | null;
}

/** The latest sent record for each property, with when it is next due. Older versions and drafts don't count. */
async function latestPerProperty(db: Db, eng: Engineer, clock: Clock): Promise<DueRecord[]> {
  const today = londonDate(clock.now());
  const rows = await withTenant(db, eng.id, async (tx) => ({
    docs: await tx.select().from(documents).where(eq(documents.type, 'gas_safety_record')).orderBy(desc(documents.createdAt)),
    rems: await tx.select().from(certReminders),
  }));
  const best = new Map<string, { doc: (typeof rows.docs)[number]; check: string }>();
  for (const doc of rows.docs) {
    if (doc.status !== 'sent' && doc.status !== 'paid') continue;
    const r = gsrFromContent(doc.content);
    const address = (r?.propertyAddress ?? '').trim();
    if (!r || !r.checkDate || !address) continue;
    const key = address.toLowerCase();
    const cur = best.get(key);
    if (!cur || r.checkDate > cur.check) best.set(key, { doc, check: r.checkDate });
  }
  return [...best.values()].map(({ doc, check }) => {
    const rem = rows.rems.find((x) => x.documentId === doc.id);
    const dueDate = nextDue(check);
    return {
      documentId: doc.id, name: doc.customerName, phone: doc.customerPhone,
      address: (gsrFromContent(doc.content)!.propertyAddress).trim(), dueDate, days: daysUntil(dueDate, today),
      reminded: !!rem && rem.status !== 'skipped', asked: rem?.status === 'replied', enquiryId: rem?.enquiryId ?? null,
      kind: 'gas_safety_record' as const, state: null, offered: null,
    };
  });
}

/** The "Due soon" list for the Jobs tab: due within 60 days, or already overdue. Soonest first. */
export async function listDueSoon(db: Db, eng: Engineer, clock: Clock): Promise<DueRecord[]> {
  if (!remindersOn(eng)) return [];
  const all = await latestPerProperty(db, eng, clock);
  if (isFeatureOn(eng, 'serviceRounds') && rebookOn(eng)) await withRounds(db, eng, clock, all);
  return all.filter((d) => d.days <= DUE_SOON_DAYS).sort((a, b) => a.days - b.days);
}

/** SR2: add boiler service visits in the diary, and where each round offer has got to. */
async function withRounds(db: Db, eng: Engineer, clock: Clock, list: DueRecord[]): Promise<void> {
  const today = londonDate(clock.now());
  const rows = await withTenant(db, eng.id, async (tx) => ({
    visits: await tx.select({ b: bookings, d: documents }).from(bookings).innerJoin(documents, eq(bookings.documentId, documents.id))
      .where(inArray(bookings.status, ['pencilled', 'booked'])),
    rems: await tx.select().from(certReminders),
  }));
  const services = new Map<string, (typeof rows.visits)[number]>();
  for (const v of rows.visits) {
    if (v.d.type !== 'service_record' || (v.d.status !== 'sent' && v.d.status !== 'paid')) continue;
    const key = (gsrFromContent(v.d.content)?.propertyAddress ?? v.d.propertyAddress ?? '').trim().toLowerCase();
    const cur = services.get(key);
    if (key && (!cur || v.d.createdAt > cur.d.createdAt)) services.set(key, v);
  }
  for (const { b, d } of services.values()) {
    const rem = rows.rems.find((x) => x.documentId === d.id);
    list.push({
      documentId: d.id, name: d.customerName, phone: d.customerPhone, address: (gsrFromContent(d.content)?.propertyAddress ?? d.propertyAddress ?? '').trim(),
      dueDate: b.bookedDate, days: daysUntil(b.bookedDate, today), reminded: !!rem && rem.status !== 'skipped', asked: rem?.status === 'replied',
      enquiryId: rem?.enquiryId ?? null, kind: 'service_record', state: null, offered: null,
    });
  }
  for (const item of list) {
    const rem = rows.rems.find((x) => x.documentId === item.documentId);
    const visit = rows.visits.find((v) => v.b.documentId === item.documentId);
    const open = rem && (rem.status === 'offered' || rem.status === 'choosing' || rem.status === 'unanswered') ? rem.status : null;
    item.state = open ?? (visit?.b.status === 'booked' ? 'booked' : null);
    if (open && visit) item.offered = `${dayLabel(visit.b.bookedDate)} ${windowWords(visit.b.exactTime ?? '09:00')}`;
  }
}

/**
 * Daily cron job: text each landlord once, when their record is 30 days (or fewer) from due.
 * Safe to run as often as you like – each record is claimed before texting, so it can only ever be sent once.
 * Returns texts sent.
 */
export async function runCertReminders(db: Db, p: Providers, clock: Clock): Promise<number> {
  const now = clock.now();
  const today = londonDate(now);
  let sent = 0;
  for (const eng of await db.select().from(engineers)) {
    if (!remindersOn(eng)) continue;
    // SR2: round visits get an offer 35 days ahead instead. Claiming their reminder rows first means the texts
    // below skip them (one reminder per record).
    sent += await sendRoundOffers(db, p, eng, clock);
    sent += (await nudgeRoundOffers(db, p, eng, clock)).nudged;
    for (const d of await latestPerProperty(db, eng, clock)) {
      if (d.reminded || d.days > REMIND_DAYS || d.days < 0) continue;
      const phone = d.phone ? storedPhone(d.phone) : null;
      const claim = await withTenant(db, eng.id, (tx) =>
        tx.insert(certReminders).values({ engineerId: eng.id, documentId: d.documentId, phone: phone ?? d.phone ?? '', propertyAddress: d.address, dueDate: d.dueDate, status: 'skipped', sentAt: now }).onConflictDoNothing().returning(),
      );
      if (!claim.length) continue;
      if (!phone || phoneKind(phone) !== 'mobile' || (await isOptedOut(db, eng.id, phone))) continue;
      const first = eng.branding.ownerFirstName || eng.businessName;
      const when = await pencilledWhen(db, eng, d.documentId);
      const body = when ? pencilledReminderText(eng.businessName, first, d.address, d.dueDate, when) : reminderText(eng.businessName, first, d.address, d.dueDate);
      if (await textReminder(db, p, eng, phone, body, claim[0].id)) sent++;
    }
    // B4: boiler service customers with next year's visit pencilled in get the same "confirm" text, 30 days before it.
    for (const s of await pencilledServices(db, eng, today)) {
      if (daysUntil(s.date, today) > REMIND_DAYS) continue;
      const phone = s.phone ? storedPhone(s.phone) : null;
      const claim = await withTenant(db, eng.id, (tx) =>
        tx.insert(certReminders).values({ engineerId: eng.id, documentId: s.documentId, phone: phone ?? s.phone ?? '', propertyAddress: s.address, dueDate: s.date, status: 'skipped', sentAt: now }).onConflictDoNothing().returning(),
      );
      if (!claim.length || !phone || phoneKind(phone) !== 'mobile' || (await isOptedOut(db, eng.id, phone))) continue;
      const first = eng.branding.ownerFirstName || eng.businessName;
      if (await textReminder(db, p, eng, phone, pencilledReminderText(eng.businessName, first, s.address, null, s.when), claim[0].id)) sent++;
    }
  }
  return sent;
}

async function textReminder(db: Db, p: Providers, eng: Engineer, phone: string, body: string, claimId: string): Promise<boolean> {
  try {
    const { sid } = await p.messenger.send({ from: eng.businessNumber, to: phone, body });
    await recordOutbound(db, eng, null, 'cert_reminder', phone, body, sid);
  } catch (e) {
    console.error('Certificate reminder failed:', (e as Error).message);
    return false;
  }
  await withTenant(db, eng.id, (tx) => tx.update(certReminders).set({ status: 'sent' }).where(eq(certReminders.id, claimId)));
  return true;
}

/**
 * A customer texted YES. If it answers a recent reminder, returns the property so the new enquiry can be tied to it.
 * Marks the reminder as answered (so a second YES doesn't match it again).
 */
export async function claimReminderReply(db: Db, eng: Engineer, phone: string, clock: Clock) {
  if (!remindersOn(eng)) return null;
  const since = new Date(clock.now().getTime() - REPLY_WINDOW_DAYS * 86_400_000);
  const [rem] = await withTenant(db, eng.id, (tx) =>
    tx.select().from(certReminders).where(and(eq(certReminders.phone, phone), eq(certReminders.status, 'sent'), gte(certReminders.sentAt, since))).orderBy(desc(certReminders.sentAt)).limit(1),
  );
  return rem ?? null;
}

/** After the YES enquiry exists: link it to the reminder and fill in the property and what it is for. */
export async function linkReminderToEnquiry(db: Db, eng: Engineer, reminderId: string, enquiryId: string, address: string, dueDate: string) {
  await withTenant(db, eng.id, async (tx) => {
    await tx.update(certReminders).set({ status: 'replied', enquiryId }).where(eq(certReminders.id, reminderId));
    await tx.update(enquiries).set({ address, jobType: 'service_cert', summary: `Gas safety check due by ${dueDate} – replied YES to the reminder text` }).where(eq(enquiries.id, enquiryId));
  });
}

/** "Book in" from the Due soon list: open (or reuse) a service job for that property so Gary can use Book it. */
export async function startDueJob(db: Db, eng: Engineer, documentId: string, clock: Clock): Promise<string | null> {
  const row = (await listDueSoon(db, eng, clock)).find((d) => d.documentId === documentId);
  if (!row) return null;
  if (row.enquiryId) return row.enquiryId;
  const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'sms', rawPhone: row.phone ?? '', customerName: row.name, jobType: 'service_cert' }, clock);
  await withTenant(db, eng.id, (tx) =>
    tx.update(enquiries).set({ address: row.address, summary: `${row.kind === 'service_record' ? 'Boiler service due' : 'Gas safety check due by'} ${longDate(row.dueDate)} – started from the Due soon list` }).where(eq(enquiries.id, enquiry.id)),
  );
  return enquiry.id;
}
