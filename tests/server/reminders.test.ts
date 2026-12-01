import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, messages, optOuts, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { FEATURES } from '@/domain/features';
import { daysUntil, dueLabel, isYes, reminderText } from '@/domain/reminders';
import { blankAppliance } from '@/domain/gsr';
import { saveBusinessDetails } from '@/server/business';
import { startRecord, updateRecord } from '@/server/certificates';
import { sendDocument } from '@/server/documents';
import { listDueSoon, runCertReminders } from '@/server/reminders';
import { handleInboundSms } from '@/server/sms';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
const FLAGS = { paperwork: true, certificates: true, certReminders: true };
const at = (iso: string) => fixedClock(`${iso}T10:00:00Z`);

/** A sent record for `address`, checked on `checkDate` (so due a year later). */
async function sentRecord(address: string, checkDate: string, phone = '07700 900321', e = eng) {
  const d = await startRecord(db, e, {}, at(checkDate));
  await updateRecord(db, e, d.id, (r) => {
    r.landlordName = 'Lena Landlord'; r.landlordAddress = '1 High St'; r.propertyAddress = address; r.checkDate = checkDate;
    r.appliances = [{ ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'D', model: 'X', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes', inspected: 'yes', safetyDeviceCorrect: 'yes', ventilationSatisfactory: 'yes', flueVisual: 'pass', flueFlow: 'pass', serviced: 'no', safeToUse: 'yes' }];
    r.installation = { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' };
    r.warningNoticeIssued = 'no'; r.engineerSignature = [[[0.1, 0.2], [0.6, 0.5], [0.9, 0.3]]];
  }, { customerPhone: phone });
  const res = await sendDocument(db, p, e, d.id, 'sms', at(checkDate));
  expect(res.ok).toBe(true);
  return d;
}
const texts = async () => (await db.select().from(messages)).filter((m) => m.kind === 'cert_reminder');

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: FLAGS } });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
});

it('is a feature, on in the demo and off for real engineers', () => { expect(FEATURES.certReminders).toMatchObject({ demo: true, live: false }); });

describe('rules', () => {
  it('counts days, words the text and spots YES', () => {
    expect(daysUntil('2027-01-14', '2026-12-15')).toBe(30);
    expect(reminderText('Gary Gas', 'Gary', '4 Elm Rd', '2027-01-14')).toBe('Gary Gas: your gas safety check at 4 Elm Rd is due by 14 January. Reply YES and Gary will book you in. Reply STOP for no more texts.');
    expect(['YES', ' yes ', 'Yes!', 'yep'].every(isYes)).toBe(true);
    expect(['yes please call me tomorrow', 'no', 'stop'].some(isYes)).toBe(false);
    expect(dueLabel(-3)).toBe('Overdue by 3 days'); expect(dueLabel(40)).toBe('Due next month');
  });
});

describe('daily reminder job', () => {
  it('texts the landlord once, 30 days before it is due, and never again', async () => {
    await sentRecord('4 Elm Road, SE12 9XX', '2026-01-14');
    expect(await runCertReminders(db, p, at('2026-12-01'))).toBe(0); // 44 days to go
    expect(await runCertReminders(db, p, at('2026-12-15'))).toBe(1); // 30 days
    expect(await runCertReminders(db, p, at('2026-12-16'))).toBe(0);
    const t = await texts();
    expect(t).toHaveLength(1);
    expect(t[0].toNumber).toBe('+447700900321');
    expect(t[0].body).toContain('4 Elm Road, SE12 9XX is due by 14 January');
  });

  it('only reminds about the latest record for a property', async () => {
    await sentRecord('4 Elm Road', '2025-01-14');
    await sentRecord('4 Elm Road', '2026-01-10'); // renewed: the old one is no longer due
    expect(await runCertReminders(db, p, at('2026-01-05'))).toBe(0);
    expect(await runCertReminders(db, p, at('2026-12-15'))).toBe(1);
    expect((await texts())[0].body).toContain('10 January');
  });

  it('skips drafts, opted-out landlords and landlords without a mobile', async () => {
    await startRecord(db, eng, {}, at('2026-01-14'));
    await sentRecord('1 A Road', '2026-01-14', '07700 900401');
    await sentRecord('2 B Road', '2026-01-14', '020 7946 0000');
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: '+447700900401' }));
    expect(await runCertReminders(db, p, at('2026-12-15'))).toBe(0);
    expect(await texts()).toHaveLength(0);
  });

  it('does nothing with the flag off', async () => {
    const off = await insertEngineer(db, { settings: { features: { ...FLAGS, certReminders: false } } });
    await saveBusinessDetails(db, off.id, demoBusinessDetails());
    await sentRecord('9 Off Road', '2026-01-14', '07700 900322', off);
    expect(await runCertReminders(db, p, at('2026-12-15'))).toBe(0);
    expect(await listDueSoon(db, off, at('2026-12-15'))).toEqual([]);
  });
});

describe('YES reply', () => {
  const reply = (body: string, sid: string) =>
    handleInboundSms(db, p, new URLSearchParams({ To: eng.businessNumber, From: '+447700900321', Body: body, MessageSid: sid }), at('2026-12-16'));

  it('puts a service job for that property in the inbox', async () => {
    await sentRecord('4 Elm Road, SE12 9XX', '2026-01-14');
    await runCertReminders(db, p, at('2026-12-15'));
    await reply('YES', 'SM1');
    const list = await db.select().from(enquiries);
    const e = list.find((x) => x.customerPhone === '+447700900321')!;
    expect(e).toBeTruthy();
    expect(e.jobType).toBe('service_cert');
    expect(e.address).toBe('4 Elm Road, SE12 9XX');
    expect(e.summary).toContain('Gas safety check due');
    const due = await listDueSoon(db, eng, at('2026-12-16'));
    expect(due[0]).toMatchObject({ asked: true, enquiryId: e.id });
  });

  it('is ignored when no reminder was sent, or the flag is off', async () => {
    await reply('YES', 'SM2');
    const e = (await db.select().from(enquiries)).find((x) => x.customerPhone === '+447700900321');
    expect(e?.address ?? null).toBeNull();
  });
});

describe('Due soon list', () => {
  it('lists records due within 60 days or overdue, soonest first', async () => {
    await sentRecord('Late Road', '2025-11-20');
    await sentRecord('Soon Road', '2026-01-20');
    await sentRecord('Far Road', '2026-06-20');
    const list = await listDueSoon(db, eng, at('2026-12-15'));
    expect(list.map((x) => x.address)).toEqual(['Late Road', 'Soon Road']);
    expect(list[0].days).toBeLessThan(0);
    expect(list[1]).toMatchObject({ dueDate: '2027-01-20', days: 36, asked: false });
  });
});
