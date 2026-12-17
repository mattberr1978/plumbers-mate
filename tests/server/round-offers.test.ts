import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { eq } from 'drizzle-orm';
import { bookings, certReminders, documents, engineers, enquiries, messages, optOuts, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { blankAppliance } from '@/domain/gsr';
import { saveBusinessDetails } from '@/server/business';
import { startRecord, updateRecord } from '@/server/certificates';
import { sendDocument } from '@/server/documents';
import { listInbox } from '@/server/inbox';
import { listDueSoon, runCertReminders } from '@/server/reminders';
import { handleInboundSms } from '@/server/sms';
import { pencilInNextVisit } from '@/server/rebook';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
const FLAGS = { paperwork: true, certificates: true, certReminders: true, bookIt: true, autoRebook: true, serviceRounds: true };
const ROUNDS = { perDay: 7, start: '09:00' };
const at = (iso: string, time = '10:00') => fixedClock(`${iso}T${time}:00Z`);
let sid = 0;

const appliance = { ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'D', model: 'X', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes' as const, inspected: 'yes' as const, safetyDeviceCorrect: 'yes' as const, ventilationSatisfactory: 'yes' as const, flueVisual: 'pass' as const, flueFlow: 'pass' as const, serviced: 'no' as const, safeToUse: 'yes' as const };
const ink = [[[0.1, 0.2], [0.6, 0.5], [0.9, 0.3]]] as [number, number][][];

/** A record sent for `address` on `checkDate`, with next year's visit pencilled in (as the Send button does). */
async function sentRecord(address: string, checkDate: string, opts: { phone?: string; kind?: 'landlord' | 'service' } = {}) {
  const d = await startRecord(db, eng, { kind: opts.kind ?? 'landlord' }, at(checkDate, '15:07'));
  await updateRecord(db, eng, d.id, (r) => {
    r.landlordName = 'Lena Landlord'; r.landlordAddress = '1 High St'; r.propertyAddress = address; r.checkDate = checkDate;
    r.appliances = [appliance];
    if (opts.kind === 'service') { r.service = { cleaned: 'yes', seals: 'yes', burner: 'yes', heatExchanger: 'yes', condensate: 'yes' }; r.appliances = [{ ...appliance, co: '10' }]; }
    r.installation = { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' };
    r.warningNoticeIssued = 'no'; r.engineerSignature = ink;
  }, { customerPhone: opts.phone ?? '07700 900321' });
  expect((await sendDocument(db, p, eng, d.id, 'sms', at(checkDate, '15:07'))).ok).toBe(true);
  await pencilInNextVisit(db, eng, d.id, at(checkDate, '15:07'));
  return d;
}

const out = async () => (await db.select().from(messages)).filter((m) => m.direction === 'out' && (m.kind === 'cert_reminder' || m.kind === 'booking_confirm')).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
const rems = async () => db.select().from(certReminders);
/** Inbox jobs, not counting the Lee job the diary is built round. */
const jobs = async () => (await db.select().from(enquiries)).filter((e) => e.customerName !== 'Ann Anchor');
const live = async () => (await db.select().from(bookings)).filter((b) => b.status !== 'cancelled' && b.documentId).sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
const reply = (body: string, day: string, from = '+447700900321') =>
  handleInboundSms(db, p, new URLSearchParams({ From: from, To: eng.businessNumber, Body: body, MessageSid: `SM${++sid}` }), at(day, '11:00'));

/**
 * No service days any more: Gary already has a job in Lee (SE12) on Tue 11 Jan 2028, 4–6pm, so next year's SE12
 * visits build up on that day (from 9am).
 */
async function setUp(features: Record<string, boolean> = FLAGS, rounds: Record<string, unknown> = ROUNDS) {
  eng = await insertEngineer(db, { settings: { features, rounds: rounds as typeof ROUNDS } });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
  await withTenant(db, eng.id, async (tx) => {
    const [e] = await tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerName: 'Ann Anchor', customerPhone: '+447700900999', postcode: 'SE12 8AA', jobType: 'no_heat', status: 'booked', installToken: `anchor-${Math.random()}` }).returning();
    await tx.insert(bookings).values({ engineerId: eng.id, enquiryId: e.id, status: 'booked', bookedDate: '2028-01-11', slot: 'exact', exactTime: '16:00', startAt: new Date('2028-01-11T16:00:00Z'), endAt: new Date('2028-01-11T18:00:00Z') });
  });
}

beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); sid = 0; });

// A landlord record checked Thu 14 Jan 2027 is due Fri 14 Jan 2028 → pencilled next to the Lee job, Tue 11 Jan 2028 9am.
// 35 days before is Tue 7 Dec 2027.
const OFFER_DAY = '2027-12-07';

describe('sending the offer', () => {
  it('one offer 35 days before, with the 2-hour window; never twice', async () => {
    await setUp();
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14');
    expect(await runCertReminders(db, p, at('2027-12-06'))).toBe(0);
    expect(await runCertReminders(db, p, at(OFFER_DAY))).toBe(1);
    expect(await runCertReminders(db, p, at(OFFER_DAY, '10:01'))).toBe(0);
    expect(await runCertReminders(db, p, at('2027-12-08'))).toBe(0);
    const t = await out();
    expect(t).toHaveLength(1);
    expect(t[0].body).toBe("Gary Gas: your gas safety check is due. Gary's in Lee on Tue 11 Jan – can he come 9–11am? Your certificate keeps its current expiry date. Reply YES to book, or OTHER for a different day.");
    expect((await rems())[0]).toMatchObject({ status: 'offered', dueDate: '2028-01-14' });
  });

  it('a boiler service on the round gets the service wording', async () => {
    await setUp();
    await sentRecord('12 Burnt Ash Hill, SE12 0AA', '2027-01-14', { kind: 'service' });
    const [b] = await live();
    expect(b.status).toBe('pencilled');
    const offerDay = new Date(Date.parse(`${b.bookedDate}T12:00:00Z`) - 35 * 86_400_000).toISOString().slice(0, 10);
    expect(await runCertReminders(db, p, at(offerDay))).toBe(1);
    expect((await out())[0].body).toMatch(/^Gary Gas: your boiler service is due\. Gary's in Lee on Tue .* – can he come 9–11am\? Reply YES/);
  });

  it('a landlord with 3 properties on the same day gets one text naming them all', async () => {
    await setUp();
    await sentRecord('1 A Road, SE12 9XX', '2027-01-14', { phone: '07700 900333' });
    await sentRecord('2 B Road, SE12 9XY', '2027-01-14', { phone: '07700 900333' });
    await sentRecord('3 C Road, SE12 9XZ', '2027-01-14', { phone: '+447700900333' });
    expect((await live()).map((b) => [b.bookedDate, b.exactTime])).toEqual([['2028-01-11', '09:00'], ['2028-01-11', '10:00'], ['2028-01-11', '11:00']]);
    expect(await runCertReminders(db, p, at(OFFER_DAY))).toBe(1);
    const t = await out();
    expect(t).toHaveLength(1);
    expect(t[0].body).toBe('Gary Gas: the gas safety checks at 1 A Road, 2 B Road and 3 C Road are due. Gary can do them all on Tue 11 Jan from 9am. Your certificates keep their current expiry dates. Reply YES to book, or OTHER for a different day.');
    const r = await rems();
    expect(r).toHaveLength(3);
    expect(new Set(r.map((x) => x.groupKey)).size).toBe(1);
  });

  it('one nudge 4 days later, then "Not answered" – no third text', async () => {
    await setUp();
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14');
    await runCertReminders(db, p, at(OFFER_DAY));
    expect(await runCertReminders(db, p, at('2027-12-10'))).toBe(0);
    expect(await runCertReminders(db, p, at('2027-12-11'))).toBe(1);
    expect(await runCertReminders(db, p, at('2027-12-11', '10:01'))).toBe(0);
    expect((await out())[1].body).toBe('Gary Gas: just checking – can Gary come on Tue 11 Jan, 9–11am? Reply YES to book, or OTHER for a different day.');
    expect((await rems())[0].status).toBe('offered');
    expect(await runCertReminders(db, p, at('2027-12-15'))).toBe(0);
    expect((await rems())[0].status).toBe('unanswered');
    expect(await runCertReminders(db, p, at('2027-12-20'))).toBe(0);
    expect(await out()).toHaveLength(2);
  });

  it('never texts an opted-out number', async () => {
    await setUp();
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14');
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900321' }));
    expect(await runCertReminders(db, p, at(OFFER_DAY))).toBe(0);
    expect(await runCertReminders(db, p, at('2027-12-15'))).toBe(0);
    expect(await out()).toHaveLength(0);
    expect((await rems())[0].status).toBe('skipped');
  });

  it('a visit with nothing near it stays on the 51-week day, and is still offered', async () => {
    await setUp();
    await sentRecord('2 Birch Way, SE9 4AB', '2027-01-14'); // nothing in SE9 → 51-week rule, Thu 6 Jan 2028 3pm
    expect(await runCertReminders(db, p, at('2027-12-02'))).toBe(1);
    expect((await out())[0].body).toContain('on Thu 6 Jan – can he come 3–5pm?');
  });

  it('flag off → the reminder texts exactly as before', async () => {
    await setUp({ ...FLAGS, serviceRounds: false });
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14');
    expect(await runCertReminders(db, p, at(OFFER_DAY))).toBe(0);
    expect(await runCertReminders(db, p, at('2027-12-15'))).toBe(1);
    expect((await out())[0].body).toBe('Gary Gas: your gas safety check at 4 Elm Road, Lee, SE12 9XX is due by 14 January. Gary has pencilled you in for Thu 6 Jan at 3pm. Reply YES to confirm, or CHANGE and Gary will call you. Reply STOP for no more texts.');
    expect((await rems())[0]).toMatchObject({ status: 'sent', groupKey: null });
  });
});

describe('replies', () => {
  async function offered() {
    await setUp();
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14');
    await runCertReminders(db, p, at(OFFER_DAY));
  }

  it('YES books it, one confirmation, nothing in the inbox', async () => {
    await offered();
    await reply('Yes', '2027-12-08');
    expect((await live()).map((b) => [b.status, b.bookedDate, b.exactTime])).toEqual([['booked', '2028-01-11', '09:00']]);
    expect((await rems())[0].status).toBe('replied');
    const t = await out();
    expect(t[t.length - 1]).toMatchObject({ kind: 'booking_confirm' });
    expect(t[t.length - 1].body).toContain("you're booked for Tue 11 Jan 9–11am");
    expect(await listInbox(db, eng.id, at('2027-12-08'))).toHaveLength(0);
  });

  it('YES after it went to "Not answered" still books it', async () => {
    await offered();
    await runCertReminders(db, p, at('2027-12-11'));
    await runCertReminders(db, p, at('2027-12-15'));
    await reply('YES', '2027-12-16');
    expect((await live())[0].status).toBe('booked');
  });

  it('YES from a landlord with 3 visits that day books all 3, one confirmation listing them', async () => {
    await setUp();
    for (const a of ['1 A Road, SE12 9XX', '2 B Road, SE12 9XY', '3 C Road, SE12 9XZ']) await sentRecord(a, '2027-01-14', { phone: '07700 900333' });
    await runCertReminders(db, p, at(OFFER_DAY));
    await reply('yes', '2027-12-08', '+447700900333');
    expect((await live()).map((b) => b.status)).toEqual(['booked', 'booked', 'booked']);
    const confirms = (await out()).filter((m) => m.kind === 'booking_confirm');
    expect(confirms).toHaveLength(1);
    expect(confirms[0].body).toContain("you're booked for Tue 11 Jan from 9am (1 A Road, 2 B Road and 3 C Road)");
  });

  it('OTHER offers the nearest working days with room; then "2" moves and books it', async () => {
    await offered();
    await reply('Other please', '2027-12-08');
    const [r] = await rems();
    expect(r).toMatchObject({ status: 'choosing', choices: [{ date: '2028-01-10', time: '09:00' }, { date: '2028-01-12', time: '09:00' }] });
    expect((await out()).pop()!.body).toBe('Gary Gas: Gary can do 1) Mon 10 Jan 9–11am or 2) Wed 12 Jan 9–11am. Reply 1 or 2, or CALL and Gary will ring you.');
    expect((await live())[0].status).toBe('pencilled'); // OTHER never cancels it
    await reply('2', '2027-12-09');
    expect((await live()).map((b) => [b.status, b.bookedDate, b.exactTime])).toEqual([['booked', '2028-01-12', '09:00']]);
    expect((await out()).pop()!.body).toContain("you're booked for Wed 12 Jan 9–11am");
    expect(await listInbox(db, eng.id, at('2027-12-09'))).toHaveLength(0);
  });

  it('OTHER offers a day already near them first, and skips full days', async () => {
    await setUp(FLAGS, { ...ROUNDS, perDay: 2 });
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14'); // Tue 11 Jan, next to the Lee job – now full
    await sentRecord('8 Ash Close, SE12 8QQ', '2027-01-14', { phone: '07700 900222' }); // 11 Jan full → 51-week rule, Thu 6 Jan
    await runCertReminders(db, p, at(OFFER_DAY));
    await reply('other', '2027-12-08');
    const mine = (await rems()).find((x) => x.phone === '+447700900321')!;
    expect(mine.choices.map((c) => c.date)).toEqual(['2028-01-06', '2028-01-10']);
  });

  it('OTHER with no other day free → "Gary will ring you" and an inbox job; the visit stays pencilled', async () => {
    await offered();
    await db.update(engineers).set({ settings: { ...eng.settings, workdays: [2] } }).where(eq(engineers.id, eng.id)); // Tuesdays only
    await reply('OTHER', '2028-01-05'); // only Tue 11 Jan is left in the window
    expect((await out()).pop()!.body).toBe('Gary Gas: Gary will ring you to sort a day.');
    const inbox = await listInbox(db, eng.id, at('2028-01-05'));
    expect(inbox).toHaveLength(1);
    const [e] = await jobs();
    expect(e.summary).toBe('Wants a different day (pencilled in for Tue 11 Jan at 9am) – call them back');
    expect(e.address).toBe('4 Elm Road, Lee, SE12 9XX');
    expect((await live())[0].status).toBe('pencilled');
    expect((await rems())[0]).toMatchObject({ status: 'replied', enquiryId: e.id });
  });

  it('CALL, or anything else while choosing → inbox job', async () => {
    await offered();
    await reply('other', '2027-12-08');
    await reply('Neither works sorry', '2027-12-09');
    const [e] = await jobs();
    expect(e.summary).toContain('Wants a different day');
    expect((await live())[0].status).toBe('pencilled');
  });

  it('"1" with no choices sent earlier is an ordinary message', async () => {
    await offered();
    await reply('1', '2027-12-08');
    const [e] = await jobs();
    expect(e.summary ?? '').not.toContain('different day');
    expect((await rems())[0].status).toBe('offered');
    expect((await live())[0].status).toBe('pencilled');
  });

  it('a reply only matches the newest open offer for that number', async () => {
    await setUp();
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14'); // Tue 11 Jan, offered 7 Dec
    // A second property on another day for the same number (pencilled under another number first, as a landlord's
    // properties would otherwise share a day): Blackheath, nothing near → 51-week rule, Thu 13 Jan, offered 9 Dec.
    const second = await sentRecord('9 Oak Lane, SE3 7AA', '2027-01-21', { phone: '07700 900999' });
    await withTenant(db, eng.id, (tx) => tx.update(documents).set({ customerPhone: '07700 900321' }).where(eq(documents.id, second.id)));
    await runCertReminders(db, p, at(OFFER_DAY));
    await runCertReminders(db, p, at('2027-12-09'));
    await reply('YES', '2027-12-09');
    const byDate = Object.fromEntries((await live()).map((b) => [b.bookedDate, b.status]));
    expect(byDate).toEqual({ '2028-01-11': 'pencilled', '2028-01-13': 'booked' });
  });

  it('flag off → YES is handled exactly as before', async () => {
    await setUp({ ...FLAGS, serviceRounds: false });
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14');
    await runCertReminders(db, p, at('2027-12-15'));
    await reply('YES', '2027-12-16');
    expect((await live())[0].status).toBe('booked');
    expect((await rems())[0].status).toBe('replied');
  });
});

describe('Due soon on the Jobs tab', () => {
  it('an unanswered offer shows as "unanswered" with the day offered', async () => {
    await setUp();
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14');
    await runCertReminders(db, p, at(OFFER_DAY));
    expect((await listDueSoon(db, eng, at(OFFER_DAY)))[0]).toMatchObject({ state: 'offered', offered: 'Tue 11 Jan 9–11am' });
    await runCertReminders(db, p, at('2027-12-11'));
    await runCertReminders(db, p, at('2027-12-15'));
    expect((await listDueSoon(db, eng, at('2027-12-15')))[0]).toMatchObject({ state: 'unanswered', phone: '07700 900321', offered: 'Tue 11 Jan 9–11am' });
  });

  it('boiler service visits appear too when service days are on', async () => {
    await setUp();
    await sentRecord('12 Burnt Ash Hill, SE12 0AA', '2027-01-14', { kind: 'service' });
    const [b] = await live();
    const list = await listDueSoon(db, eng, at(new Date(Date.parse(`${b.bookedDate}T12:00:00Z`) - 20 * 86_400_000).toISOString().slice(0, 10)));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ address: '12 Burnt Ash Hill, SE12 0AA', dueDate: b.bookedDate, kind: 'service_record' });
  });

  it('flag off → no service visits and no state', async () => {
    await setUp({ ...FLAGS, serviceRounds: false });
    await sentRecord('12 Burnt Ash Hill, SE12 0AA', '2027-01-14', { kind: 'service' });
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14');
    const list = await listDueSoon(db, eng, at('2027-12-15'));
    expect(list.map((d) => d.address)).toEqual(['4 Elm Road, Lee, SE12 9XX']);
    expect(list[0].state).toBeNull();
  });
});
