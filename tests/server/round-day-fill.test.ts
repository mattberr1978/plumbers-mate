import { beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { bookings, certReminders, enquiries, messages, type Engineer } from '@/db/schema';
import { bookingWindow } from '@/domain/booking';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { blankAppliance } from '@/domain/gsr';
import { saveBusinessDetails } from '@/server/business';
import { startRecord, updateRecord } from '@/server/certificates';
import { sendDocument } from '@/server/documents';
import { pencilInNextVisit } from '@/server/rebook';
import { fillCandidates, fillDay } from '@/server/round-day';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer; let n = 0;
const FLAGS = { paperwork: true, certificates: true, certReminders: true, bookIt: true, autoRebook: true, serviceRounds: true };
const ROUNDS = { perDay: 3, start: '09:00' };
const at = (iso: string, time = '10:00') => fixedClock(`${iso}T${time}:00Z`);
const today = at('2027-11-20');
// Records checked Thu 14 Jan 2027 are due 14 Jan 2028, so can be done from 14 Nov 2027: Tue 14 Dec 2027 is inside.
const DAY = '2027-12-14';

const appliance = { ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'D', model: 'X', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes' as const, inspected: 'yes' as const, safetyDeviceCorrect: 'yes' as const, ventilationSatisfactory: 'yes' as const, flueVisual: 'pass' as const, flueFlow: 'pass' as const, serviced: 'no' as const, safeToUse: 'yes' as const };
const ink = [[[0.1, 0.2], [0.6, 0.5], [0.9, 0.3]]] as [number, number][][];

async function sentRecord(name: string, address: string, phone: string, checkDate = '2027-01-14') {
  const d = await startRecord(db, eng, { kind: 'landlord' }, at(checkDate, '15:07'));
  await updateRecord(db, eng, d.id, (r) => {
    r.landlordName = name; r.landlordAddress = '1 High St'; r.propertyAddress = address; r.checkDate = checkDate;
    r.appliances = [appliance];
    r.installation = { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' };
    r.warningNoticeIssued = 'no'; r.engineerSignature = ink;
  }, { customerPhone: phone });
  expect((await sendDocument(db, p, eng, d.id, 'sms', at(checkDate, '15:07'))).ok).toBe(true);
  await pencilInNextVisit(db, eng, d.id, at(checkDate, '15:07'));
  return d;
}

/** A job already booked on the day, from an enquiry. */
async function bookedJob(postcode: string, time: string) {
  const [e] = await db.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 2, customerName: 'Already Booked', customerPhone: '+447700900555', phoneKind: 'mobile', postcode, installToken: `t${++n}` }).returning();
  const { start, end } = bookingWindow(DAY, 'exact', 'service_cert', time);
  await db.insert(bookings).values({ engineerId: eng.id, enquiryId: e.id, bookedDate: DAY, slot: 'exact', exactTime: time, startAt: start, endAt: end, status: 'booked' });
}

const offers = async () => (await db.select().from(messages)).filter((m) => m.direction === 'out' && m.kind === 'cert_reminder');

async function setUp(features: Record<string, boolean> = FLAGS) {
  eng = await insertEngineer(db, { settings: { features, rounds: ROUNDS } });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
}

beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
  p = createFakeProviders(db); n = 0;
});

describe('fillCandidates', () => {
  it('due customers near the day\'s jobs, nearest first – not booked, not offered, not too far', async () => {
    await setUp();
    const near = await sentRecord('Nina Near', '2 Lee Road, SE12 8LX', '07700 900341');
    const far = await sentRecord('Fred Far', '7 Burnt Ash Hill, SE12 9QR', '07700 900342');
    const other = await sentRecord('Other Area', '1 Blackheath Village, SE3 9RW', '07700 900343'); // next door, another district
    await sentRecord('Tim Tooting', '1 Mitcham Road, SW17 9NA', '07700 900347'); // across London – too far
    const booked = await sentRecord('Bob Booked', '3 Lee Road, SE12 8NT', '07700 900344');
    await db.update(bookings).set({ status: 'booked' }).where(eq(bookings.documentId, booked.id));
    const offered = await sentRecord('Olive Offered', '4 Lee Road, SE12 8QF', '07700 900345');
    await db.insert(certReminders).values({ engineerId: eng.id, documentId: offered.id, phone: '+447700900345', propertyAddress: 'x', dueDate: '2028-01-14', status: 'offered' });
    const tooEarly = await sentRecord('Tom Early', '5 Lee Road, SE12 8AJ', '07700 900346', '2027-06-01'); // can't be done before Apr 2028
    await bookedJob('SE12 8LJ', '09:00'); // the day's first job – the day builds round it
    const c = await fillCandidates(db, p, eng, DAY, today);
    expect(c.map((x) => x.documentId)).toEqual([near.id, other.id, far.id]);
    expect(c[0]).toMatchObject({ name: 'Nina Near', outcode: 'SE12', dueDate: '2028-01-14' });
    expect(c[0].minutesFromNearestStop!).toBeLessThan(c[2].minutesFromNearestStop!);
    expect(c.some((x) => x.documentId === tooEarly.id)).toBe(false);
  });

  it('nothing for a day in the past, an empty day, a full day, or with day planning off', async () => {
    await setUp();
    await sentRecord('Nina Near', '2 Lee Road, SE12 8LX', '07700 900341');
    expect(await fillCandidates(db, p, eng, DAY, today)).toEqual([]); // nothing on the day yet to build round
    expect(await fillCandidates(db, p, eng, DAY, at('2027-12-14'))).toEqual([]);
    await bookedJob('SE12 8LJ', '09:00'); await bookedJob('SE12 8LJ', '10:00'); await bookedJob('SE12 8LJ', '11:00');
    expect(await fillCandidates(db, p, eng, DAY, today)).toEqual([]);
    await setUp({ ...FLAGS, serviceRounds: false });
    await sentRecord('Nina Near', '2 Lee Road, SE12 8LX', '07700 900341');
    expect(await fillCandidates(db, p, eng, DAY, today)).toEqual([]);
  });
});

describe('fillDay', () => {
  it('moves the visit to that day at the next free time and offers it by text now', async () => {
    await setUp();
    const near = await sentRecord('Nina Near', '2 Lee Road, SE12 8LX', '07700 900341');
    await bookedJob('SE12 8LJ', '09:00');
    expect(await fillDay(db, p, eng, DAY, [near.id], today)).toBe(1);
    const [b] = await db.select().from(bookings).where(eq(bookings.documentId, near.id));
    expect(b).toMatchObject({ bookedDate: DAY, exactTime: '10:00', status: 'pencilled' });
    const t = await offers();
    expect(t).toHaveLength(1);
    expect(t[0].toNumber).toBe('+447700900341');
    expect(t[0].body).toMatch(/Gary's in Lee on Tue 14 Dec – can he come 10am–12pm\?.*Reply YES to book/);
    expect((await db.select().from(certReminders))[0]).toMatchObject({ documentId: near.id, status: 'offered' });
    // Not offered twice.
    expect(await fillDay(db, p, eng, DAY, [near.id], today)).toBe(0);
    expect(await offers()).toHaveLength(1);
  });

  it('a landlord\'s two properties go in one text; never more than the gaps', async () => {
    await setUp();
    const a = await sentRecord('Lena Landlord', '2 Lee Road, SE12 8LX', '07700 900351');
    const b = await sentRecord('Lena Landlord', '6 Lee Road, SE12 8LX', '07700 900351');
    const c = await sentRecord('Third Person', '8 Lee Road, SE12 8NT', '07700 900352');
    await bookedJob('SE12 8LJ', '09:00');
    expect(await fillDay(db, p, eng, DAY, [a.id, b.id, c.id], today)).toBe(2);
    const t = await offers();
    expect(t).toHaveLength(1);
    expect(t[0].body).toMatch(/2 Lee Road.*6 Lee Road/);
    const [cb] = await db.select().from(bookings).where(eq(bookings.documentId, c.id));
    expect(cb.bookedDate).not.toBe(DAY);
  });

  it('only fills from the candidates, and not with day planning off', async () => {
    await setUp({ ...FLAGS, serviceRounds: false });
    const near = await sentRecord('Nina Near', '2 Lee Road, SE12 8LX', '07700 900341');
    expect(await fillDay(db, p, eng, DAY, [near.id], today)).toBe(0);
    expect(await offers()).toHaveLength(0);
  });
});
