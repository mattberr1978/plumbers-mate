import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { bookings, engineers, enquiries, optOuts, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock, reminderTime } from '@/domain/time';
import { bookEnquiry, cancelBooking } from '@/server/bookings';
import { runBookingReminders } from '@/server/booking-reminders';
import { insertEngineer } from '../helpers';

const WED = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer; let n = 0;
async function add(e: Partial<typeof enquiries.$inferInsert> = {}) {
  n++;
  const [row] = await withTenant(db, eng.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: `+4477009003${String(n).padStart(2, '0')}`, jobType: 'service_cert', installToken: `br${n}-${Math.random()}`, ...e }).returning(),
  );
  return row;
}
const reminders = async () => (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string }).filter((m) => m.body.startsWith('Reminder:'));
const make = (features: Record<string, boolean>) => insertEngineer(db, { settings: { features } });
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await make({ bookIt: true }); });

describe('reminderTime', () => {
  it('is 18:00 London the day before, across the clock change', () => {
    expect(reminderTime('2026-12-03').toISOString()).toBe('2026-12-02T18:00:00.000Z');
    expect(reminderTime('2026-06-03').toISOString()).toBe('2026-06-02T17:00:00.000Z');
    expect(reminderTime('2026-03-29').toISOString()).toBe('2026-03-28T18:00:00.000Z');
    expect(reminderTime('2026-10-25').toISOString()).toBe('2026-10-24T17:00:00.000Z');
  });
});

describe('booking reminder – on', () => {
  it('texts once at 18:00 the day before, not earlier', async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    expect(await runBookingReminders(db, p, fixedClock('2026-12-02T17:59:00Z'))).toBe(0);
    expect(await runBookingReminders(db, p, fixedClock('2026-12-02T18:00:00Z'))).toBe(1);
    expect(await runBookingReminders(db, p, fixedClock('2026-12-02T19:00:00Z'))).toBe(0);
    expect(await reminders()).toEqual([expect.objectContaining({ to: e.customerPhone, body: 'Reminder: Gary Gas is booked for tomorrow morning. Reply here if you need to change it.' })]);
  });

  it('says the exact time for exact bookings', async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'exact', time: '14:15' }, WED);
    await runBookingReminders(db, p, fixedClock('2026-12-02T18:30:00Z'));
    expect((await reminders())[0].body).toContain('tomorrow 2:15pm');
  });

  it('sends again if the booking is moved to a new day', async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await runBookingReminders(db, p, fixedClock('2026-12-02T18:00:00Z'));
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-04', slot: 'morning' }, fixedClock('2026-12-02T18:05:00Z'));
    expect(await runBookingReminders(db, p, fixedClock('2026-12-03T18:00:00Z'))).toBe(1);
  });

  it('skips cancelled bookings', async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await cancelBooking(db, p, eng, e.id, WED);
    expect(await runBookingReminders(db, p, fixedClock('2026-12-02T18:00:00Z'))).toBe(0);
  });

  it('skips STOP numbers and withheld numbers', async () => {
    const a = await add();
    const b = await add({ phoneKind: 'withheld', customerPhone: null });
    await bookEnquiry(db, p, eng, a.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await bookEnquiry(db, p, eng, b.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await withTenant(db, eng.id, (tx) => tx.insert(optOuts).values({ engineerId: eng.id, phone: a.customerPhone! }));
    expect(await runBookingReminders(db, p, fixedClock('2026-12-02T18:00:00Z'))).toBe(0);
    expect(await reminders()).toEqual([]);
  });

  it("doesn't remind for a booking made after 18:00 the day before", async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, fixedClock('2026-12-02T18:30:00Z'));
    expect(await runBookingReminders(db, p, fixedClock('2026-12-02T19:00:00Z'))).toBe(0);
  });

  it("doesn't remind once the visit has started", async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    expect(await runBookingReminders(db, p, fixedClock('2026-12-03T08:30:00Z'))).toBe(0);
    const [row] = await withTenant(db, eng.id, (tx) => tx.select().from(bookings).where(eq(bookings.enquiryId, e.id)));
    expect(row.reminderSentAt).toBeNull();
  });
});

describe('booking reminder – off', () => {
  it('sends nothing when Book it is switched off', async () => {
    const e = await add();
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await db.update(engineers).set({ settings: { ...eng.settings, features: { bookIt: false } } }).where(eq(engineers.id, eng.id));
    expect(await runBookingReminders(db, p, fixedClock('2026-12-02T18:00:00Z'))).toBe(0);
    expect(await reminders()).toEqual([]);
  });
});
