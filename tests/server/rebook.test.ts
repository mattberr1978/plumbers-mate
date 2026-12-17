import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { bookings, enquiries, messages, optOuts, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { FEATURES } from '@/domain/features';
import { blankAppliance } from '@/domain/gsr';
import { saveBusinessDetails } from '@/server/business';
import { correctRecord, startRecord, updateRecord } from '@/server/certificates';
import { sendDocument } from '@/server/documents';
import { listJobs } from '@/server/jobs';
import { listInbox } from '@/server/inbox';
import { runCertReminders } from '@/server/reminders';
import { handleInboundSms } from '@/server/sms';
import { movePencilled, pencilInNextVisit, pencilledFor, removePencilled } from '@/server/rebook';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
const FLAGS = { paperwork: true, certificates: true, certReminders: true, bookIt: true, autoRebook: true, serviceRounds: false };
/** The record is started (the visit) at 3:07pm London time in winter. */
const at = (iso: string, time = '15:07') => fixedClock(`${iso}T${time}:00Z`);
let sid = 0;

const appliance = { ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'D', model: 'X', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes' as const, inspected: 'yes' as const, safetyDeviceCorrect: 'yes' as const, ventilationSatisfactory: 'yes' as const, flueVisual: 'pass' as const, flueFlow: 'pass' as const, serviced: 'no' as const, safeToUse: 'yes' as const };
const ink = [[[0.1, 0.2], [0.6, 0.5], [0.9, 0.3]]] as [number, number][][];

/** A landlord record for `address` checked on `checkDate`, sent, then next year's visit pencilled in (as the Send button does). */
async function sentRecord(address: string, checkDate: string, opts: { phone?: string; kind?: 'landlord' | 'service'; e?: Engineer } = {}) {
  const e = opts.e ?? eng;
  const d = await startRecord(db, e, { kind: opts.kind ?? 'landlord' }, at(checkDate));
  await updateRecord(db, e, d.id, (r) => {
    r.landlordName = 'Lena Landlord'; r.landlordAddress = '1 High St'; r.propertyAddress = address; r.checkDate = checkDate;
    r.appliances = [appliance];
    if (opts.kind === 'service') { r.service = { cleaned: 'yes', seals: 'yes', burner: 'yes', heatExchanger: 'yes', condensate: 'yes' }; r.appliances = [{ ...appliance, co: '10' }]; }
    r.installation = { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' };
    r.warningNoticeIssued = 'no'; r.engineerSignature = ink;
  }, { customerPhone: opts.phone ?? '07700 900321' });
  expect((await sendDocument(db, p, e, d.id, 'sms', at(checkDate))).ok).toBe(true);
  await pencilInNextVisit(db, e, d.id, at(checkDate));
  return d;
}
const live = async () => (await db.select().from(bookings)).filter((b) => b.status !== 'cancelled');
const sms = (body: string, from = '+447700900321') =>
  handleInboundSms(db, p, new URLSearchParams({ From: from, To: eng.businessNumber, Body: body, MessageSid: `SM${++sid}` }), at('2027-10-20', '10:00'));

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: FLAGS } });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
});

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.autoRebook).toMatchObject({ demo: true, live: false });
});

describe('pencilling in next year’s visit', () => {
  it('books the same property 51 weeks on, same weekday and time, as Pencilled in', async () => {
    const d = await sentRecord('4 Elm Road, SE12 9XX', '2026-11-10'); // a Tuesday
    const b = await live();
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ status: 'pencilled', documentId: d.id, enquiryId: null, bookedDate: '2027-11-02', slot: 'exact', exactTime: '15:00' });
    expect(await listJobs(db, eng, at('2026-11-10'))).toEqual([]); // not booked yet: listed apart from booked jobs
    const days = await listJobs(db, eng, at('2026-11-10'), { pencilled: true });
    const job = days.flatMap((x) => x.jobs).find((j) => j.bookingId === b[0].id)!;
    expect(job).toMatchObject({ pencilled: true, name: 'Lena Landlord', area: '4 Elm Road, SE12 9XX', jobLabel: 'Gas safety check – pencilled in, confirm by text in Oct', href: `/inbox/visit/${b[0].id}` });
    expect(await pencilledFor(db, eng, d.id)).toMatchObject({ text: 'Tue 2 Nov 2027, 3pm', status: 'pencilled' });
  });

  it('says the month the confirm text really goes out (service records: 30 days before the visit)', async () => {
    await sentRecord('9 Oak Road', '2026-11-10', { kind: 'service' });
    const [job] = (await listJobs(db, eng, at('2026-11-10'), { pencilled: true })).flatMap((x) => x.jobs);
    expect(job.jobLabel).toBe('Boiler service – pencilled in, confirm by text in Oct'); // visit Tue 2 Nov 2027 → text 3 Oct
  });

  it('moves a weekend visit to the Friday before', async () => {
    await sentRecord('4 Elm Road', '2026-12-05'); // Saturday
    expect((await live())[0].bookedDate).toBe('2027-11-26');
  });

  it('moves to an earlier free day that week if Gary is already booked then', async () => {
    await sentRecord('1 A Road', '2026-11-10');
    await sentRecord('2 B Road', '2026-11-10');
    expect((await live()).map((b) => b.bookedDate).sort()).toEqual(['2027-11-01', '2027-11-02']);
  });

  it('keeps one pencilled-in visit per property (sending again or correcting doesn’t add another)', async () => {
    const d = await sentRecord('4 Elm Road', '2026-11-10');
    await pencilInNextVisit(db, eng, d.id, at('2026-11-10'));
    const v2 = await correctRecord(db, eng, d.id, at('2026-11-11'));
    await updateRecord(db, eng, v2.id, (r) => { r.engineerSignature = ink; });
    expect((await sendDocument(db, p, eng, v2.id, 'sms', at('2026-11-11'))).ok).toBe(true);
    await pencilInNextVisit(db, eng, v2.id, at('2026-11-11'));
    const b = await live();
    expect(b).toHaveLength(1);
    expect(b[0].documentId).toBe(v2.id);
  });

  it('does nothing for drafts', async () => {
    const d = await startRecord(db, eng, {}, at('2026-11-10'));
    expect(await pencilInNextVisit(db, eng, d.id, at('2026-11-10'))).toBeNull();
    expect(await live()).toHaveLength(0);
  });

  it('flag off: nothing is created and the Jobs tab is as before', async () => {
    const off = await insertEngineer(db, { settings: { features: { ...FLAGS, autoRebook: false } } });
    await saveBusinessDetails(db, off.id, demoBusinessDetails());
    await sentRecord('4 Elm Road', '2026-11-10', { e: off });
    expect(await live()).toHaveLength(0);
    expect(await listJobs(db, off, at('2026-11-10'))).toEqual([]);
    expect(await listJobs(db, off, at('2026-11-10'), { pencilled: true })).toEqual([]);
  });

  it('Gary can move it to another day (same time) or remove it', async () => {
    const d = await sentRecord('4 Elm Road', '2026-11-10');
    const [b] = await live();
    await expect(movePencilled(db, eng, b.id, '2027-11-20', at('2026-11-12'))).rejects.toThrow(/after it is due/);
    const moved = await movePencilled(db, eng, b.id, '2027-10-26', at('2026-11-12'));
    expect(moved).toMatchObject({ bookedDate: '2027-10-26', exactTime: '15:00', status: 'pencilled' });
    await removePencilled(db, eng, b.id);
    expect(await live()).toHaveLength(0);
    expect(await pencilledFor(db, eng, d.id)).toBeNull();
  });
});

describe('the reminder text and replies', () => {
  const lastText = async (kind = 'cert_reminder') => (await db.select().from(messages)).filter((m) => m.kind === kind).at(-1);

  it('says when Gary has pencilled them in', async () => {
    await sentRecord('4 Elm Road', '2026-11-10');
    expect(await runCertReminders(db, p, at('2027-10-11', '10:00'))).toBe(1); // 30 days before due
    expect((await lastText())!.body).toBe('Gary Gas: your gas safety check at 4 Elm Road is due by 10 November. Gary has pencilled you in for Tue 2 Nov at 3pm. Reply YES to confirm, or CHANGE and Gary will call you. Reply STOP for no more texts.');
  });

  it('asks boiler service customers too, 30 days before the visit', async () => {
    await sentRecord('9 Oak Road', '2026-11-10', { kind: 'service' });
    expect(await runCertReminders(db, p, at('2027-10-02', '10:00'))).toBe(0);
    expect(await runCertReminders(db, p, at('2027-10-03', '10:00'))).toBe(1);
    expect(await runCertReminders(db, p, at('2027-10-04', '10:00'))).toBe(0);
    expect((await lastText())!.body).toBe('Gary Gas: your boiler service at 9 Oak Road is due. Gary has pencilled you in for Tue 2 Nov at 3pm. Reply YES to confirm, or CHANGE and Gary will call you. Reply STOP for no more texts.');
  });

  it('YES confirms the booking, with a confirmation text and nothing new in the inbox', async () => {
    await sentRecord('4 Elm Road', '2026-11-10');
    await runCertReminders(db, p, at('2027-10-11', '10:00'));
    await sms('Yes!');
    expect((await live())[0].status).toBe('booked');
    expect(await listInbox(db, eng.id, at('2027-10-20'))).toHaveLength(0);
    expect((await lastText('booking_confirm'))!.toNumber).toBe('+447700900321');
    const [job] = (await listJobs(db, eng, at('2027-10-20'))).flatMap((x) => x.jobs);
    expect(job).toMatchObject({ pencilled: false, jobLabel: expect.stringMatching(/ – booked$/) });
  });

  it('CHANGE puts it in the inbox for a call back and keeps it pencilled in', async () => {
    await sentRecord('4 Elm Road', '2026-11-10');
    await runCertReminders(db, p, at('2027-10-11', '10:00'));
    await sms('Change please');
    expect((await live())[0].status).toBe('pencilled');
    const rows = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'open', address: '4 Elm Road', jobType: 'service_cert' });
    expect(rows[0].summary).toContain('Wants to change the pencilled-in visit on Tue 2 Nov at 3pm');
    expect(await listInbox(db, eng.id, at('2027-10-20'))).toHaveLength(1);
  });

  it('opted-out numbers get nothing (but Gary still has it pencilled in)', async () => {
    await sentRecord('4 Elm Road', '2026-11-10');
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900321' }));
    expect(await runCertReminders(db, p, at('2027-10-11', '10:00'))).toBe(0);
    expect(await live()).toHaveLength(1);
  });

  it('flag off: the reminder text and a CHANGE reply are as before', async () => {
    await sentRecord('4 Elm Road', '2026-11-10');
    await db.update((await import('@/db/schema')).engineers).set({ settings: { ...eng.settings, features: { ...FLAGS, autoRebook: false } } });
    await runCertReminders(db, p, at('2027-10-11', '10:00'));
    expect((await lastText())!.body).toBe('Gary Gas: your gas safety check at 4 Elm Road is due by 10 November. Reply YES and Gary will book you in. Reply STOP for no more texts.');
    await sms('CHANGE');
    const [e] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries));
    expect(e.summary ?? '').not.toContain('pencilled');
    expect((await live())[0].status).toBe('pencilled'); // nothing touched
  });
});

describe('days that build themselves (no service days by area)', () => {
  const withRounds = (on: boolean) => insertEngineer(db, { settings: { features: { ...FLAGS, serviceRounds: on }, rounds: { perDay: 7, start: '09:00' } } });
  const visits = async () => (await live()).sort((a, b) => a.startAt.getTime() - b.startAt.getTime()).map((b) => [b.bookedDate, b.exactTime]);

  it('the first visit in a district goes on the old 51-week day', async () => {
    const e = await withRounds(true);
    await saveBusinessDetails(db, e.id, demoBusinessDetails());
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14', { e });
    expect(await visits()).toEqual([['2028-01-06', '15:00']]);
  });

  it('a second SE12 record joins that day, at the first free time from 9am', async () => {
    const e = await withRounds(true);
    await saveBusinessDetails(db, e.id, demoBusinessDetails());
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14', { e, phone: '07700 900111' });
    await sentRecord('8 Ash Close, SE12 8QQ', '2027-01-13', { e, phone: '07700 900222' }); // due Thu 13 Jan 2028
    expect(await visits()).toEqual([['2028-01-06', '09:00'], ['2028-01-06', '15:00']]);
  });

  it('a landlord’s property in another district goes on the same day as their other one', async () => {
    const e = await withRounds(true);
    await saveBusinessDetails(db, e.id, demoBusinessDetails());
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14', { e, phone: '07700 900333' });
    await sentRecord('2 Birch Way, SE9 4AB', '2027-01-20', { e, phone: '+447700900333' });
    expect(await visits()).toEqual([['2028-01-06', '09:00'], ['2028-01-06', '15:00']]);
  });

  it('a different district, or no postcode → the old 51-week rule', async () => {
    const e = await withRounds(true);
    await saveBusinessDetails(db, e.id, demoBusinessDetails());
    await sentRecord('2 Birch Way, SE9 4AB', '2027-01-14', { e });
    await sentRecord('Flat 2, Oak House, SE12 8QQ', '2027-01-15', { e, phone: '07700 900444' });
    expect(await visits()).toEqual([['2028-01-06', '15:00'], ['2028-01-07', '15:00']]);
  });

  it('flag off → exactly today’s B4 date', async () => {
    const e = await withRounds(false);
    await saveBusinessDetails(db, e.id, demoBusinessDetails());
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14', { e, phone: '07700 900111' });
    await sentRecord('8 Ash Close, SE12 8QQ', '2027-01-13', { e, phone: '07700 900222' });
    expect(await visits()).toEqual([['2028-01-05', '15:00'], ['2028-01-06', '15:00']]);
  });

  it('old service-day areas still stored are ignored', async () => {
    const e = await insertEngineer(db, { settings: { features: { ...FLAGS, serviceRounds: true }, rounds: { areas: [{ outcode: 'SE12', days: [2] }], perDay: 7, start: '09:00' } } });
    await saveBusinessDetails(db, e.id, demoBusinessDetails());
    await sentRecord('4 Elm Road, Lee, SE12 9XX', '2027-01-14', { e });
    expect(await visits()).toEqual([['2028-01-06', '15:00']]); // not the Tuesday
  });
});
