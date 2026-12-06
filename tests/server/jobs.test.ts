import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { bookEnquiry, cancelBooking } from '@/server/bookings';
import { listJobs, planToday } from '@/server/jobs';
import { insertEngineer } from '../helpers';

const WED = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer; let n = 0;
async function add(e: Partial<typeof enquiries.$inferInsert> = {}, owner = eng) {
  n++;
  const [row] = await withTenant(db, owner.id, (tx) =>
    tx.insert(enquiries).values({ engineerId: owner.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: `+4477009003${String(n).padStart(2, '0')}`, jobType: 'service_cert', installToken: `jb${n}-${Math.random()}`, ...e }).returning(),
  );
  return row;
}
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await insertEngineer(db, { settings: { features: { bookIt: true } } }); });

describe('booked jobs', () => {
  it('lists every booked day from today, grouped by day, in start-time order, marking days after this week', async () => {
    const a = await add({ customerName: 'Ann Late', outcode: 'SE12', areaName: 'Lee', travelMinutes: 8 });
    const b = await add({ customerName: 'Bob Early' });
    const c = await add({ customerName: 'Cat Tomorrow' });
    const far = await add({ customerName: 'Far Away' });
    await bookEnquiry(db, p, eng, a.id, { date: '2026-12-02', slot: 'exact', time: '15:00' }, WED);
    await bookEnquiry(db, p, eng, b.id, { date: '2026-12-02', slot: 'morning' }, WED);
    await bookEnquiry(db, p, eng, c.id, { date: '2026-12-03', slot: 'afternoon' }, WED);
    await bookEnquiry(db, p, eng, far.id, { date: '2026-12-10', slot: 'morning' }, WED);
    const days = await listJobs(db, eng, WED);
    expect(days.map((d) => d.date)).toEqual(['2026-12-02', '2026-12-03', '2026-12-10']);
    expect(days[0].label).toBe('Today');
    expect(days[1].label).toBe('Tomorrow');
    expect(days[2]).toMatchObject({ label: 'Thu 10 Dec', later: true });
    expect(days[0].later).toBe(false);
    expect(days[0].jobs.map((j) => j.name)).toEqual(['Bob Early', 'Ann Late']);
    expect(days[0].jobs[0].when).toBe('Morning');
    expect(days[0].jobs[1]).toMatchObject({ when: '3pm', area: 'SE12 Lee', travelMinutes: 8, enquiryId: a.id, jobLabel: 'Service or certificate' });
  });

  it('hides cancelled jobs and past days', async () => {
    const a = await add({ customerName: 'Cancelled' });
    const b = await add({ customerName: 'Yesterday' });
    await bookEnquiry(db, p, eng, a.id, { date: '2026-12-03', slot: 'morning' }, WED);
    await cancelBooking(db, p, eng, a.id, WED);
    await bookEnquiry(db, p, eng, b.id, { date: '2026-12-02', slot: 'evening' }, WED);
    expect(await listJobs(db, eng, fixedClock('2026-12-03T09:00:00Z'))).toEqual([]);
  });

  it('never shows another engineer\'s jobs', async () => {
    const other = await insertEngineer(db, { settings: { features: { bookIt: true } } });
    const e = await add({ customerName: 'Theirs' }, other);
    await bookEnquiry(db, p, other, e.id, { date: '2026-12-03', slot: 'morning' }, WED);
    expect(await listJobs(db, eng, WED)).toEqual([]);
  });

  it('is empty when the Book it feature is off', async () => {
    const off = await insertEngineer(db, { settings: { features: { bookIt: false } } });
    expect(await listJobs(db, off, WED)).toEqual([]);
  });

  it('names a withheld, unnamed customer by their job', async () => {
    const e = await add({ customerName: null, phoneKind: 'withheld', jobType: 'no_heat' });
    await bookEnquiry(db, p, eng, e.id, { date: '2026-12-04', slot: 'morning' }, WED);
    const days = await listJobs(db, eng, WED);
    expect(days[0].label).toBe('Fri 4 Dec');
    expect(days[0].jobs[0].name).toBe('No heating');
  });
});

describe('jobs by date range', () => {
  it('includes past days inside the range and leaves out days outside it; no range = from today as before', async () => {
    const a = await add({ customerName: 'Past Pat' });
    const b = await add({ customerName: 'Now Nell' });
    const c = await add({ customerName: 'Later Len' });
    const earlier = fixedClock('2026-11-25T10:00:00Z');
    await bookEnquiry(db, p, eng, a.id, { date: '2026-11-30', slot: 'morning' }, earlier);
    await bookEnquiry(db, p, eng, b.id, { date: '2026-12-02', slot: 'morning' }, WED);
    await bookEnquiry(db, p, eng, c.id, { date: '2026-12-20', slot: 'morning' }, WED);
    const last = await listJobs(db, eng, WED, { range: { from: '2026-11-23', to: '2026-11-30' } });
    expect(last.map((d) => d.jobs[0].name)).toEqual(['Past Pat']);
    expect(last[0].label).toBe('Mon 30 Nov');
    const week = await listJobs(db, eng, WED, { range: { from: '2026-11-30', to: '2026-12-06' } });
    expect(week.map((d) => d.jobs[0].name)).toEqual(['Past Pat', 'Now Nell']);
    expect((await listJobs(db, eng, WED)).map((d) => d.jobs[0].name)).toEqual(['Now Nell', 'Later Len']);
  });
});

describe('today\'s plan (C6)', () => {
  const planEng = () => insertEngineer(db, { settings: { features: { bookIt: true, dayPlan: true } } });
  it('suggests the nearest-next order with the driving total, leaving exact times alone', async () => {
    eng = await planEng();
    const far = await add({ customerName: 'Far', outcode: 'SE1' });
    const near = await add({ customerName: 'Near', outcode: 'SE13' });
    const fixed = await add({ customerName: 'Fixed', outcode: 'SE9' });
    await bookEnquiry(db, p, eng, far.id, { date: '2026-12-02', slot: 'afternoon' }, WED);
    await bookEnquiry(db, p, eng, near.id, { date: '2026-12-02', slot: 'afternoon' }, WED);
    await bookEnquiry(db, p, eng, fixed.id, { date: '2026-12-02', slot: 'exact', time: '10:00' }, WED);
    const plan = await planToday(db, p, eng, WED);
    expect(plan!.jobs.map((j) => j.name)).toEqual(['Fixed', 'Far', 'Near']);
    expect(plan!.suggested.map((j) => j.name)).toEqual(['Fixed', 'Near', 'Far']);
    expect(plan!.changed).toBe(true);
    expect(plan!.totalMinutes).toBeGreaterThan(0);
    expect(plan!.complete).toBe(true);
  });

  it('ignores other days and needs two jobs today', async () => {
    eng = await planEng();
    const a = await add({ customerName: 'A', outcode: 'SE9' });
    const b = await add({ customerName: 'B', outcode: 'SE13' });
    await bookEnquiry(db, p, eng, a.id, { date: '2026-12-02', slot: 'morning' }, WED);
    await bookEnquiry(db, p, eng, b.id, { date: '2026-12-03', slot: 'morning' }, WED);
    expect(await planToday(db, p, eng, WED)).toBeNull();
  });

  it('is off (null) when the dayPlan feature is off, even with jobs today', async () => {
    eng = await insertEngineer(db, { settings: { features: { bookIt: true, dayPlan: false } } });
    const a = await add({ customerName: 'A', outcode: 'SE9' });
    const b = await add({ customerName: 'B', outcode: 'SE13' });
    await bookEnquiry(db, p, eng, a.id, { date: '2026-12-02', slot: 'morning' }, WED);
    await bookEnquiry(db, p, eng, b.id, { date: '2026-12-02', slot: 'morning' }, WED);
    expect(await planToday(db, p, eng, WED)).toBeNull();
  });
});
