import { beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { bookings, engineers, enquiries, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { createRouteDay, listRouteDays, markStop, runView } from '@/server/route-day';
import { groupInbox } from '@/domain/inbox-groups';
import { listInbox } from '@/server/inbox';
import { saveContract } from '@/server/contracts';
import { FIRST_CALLERS, appHome, todayHomeOn, todayView } from '@/server/today';
import { insertEngineer } from '../helpers';

const DAY = '2026-12-15';
const at = (hhmm: string, day = DAY) => fixedClock(`${day}T${hhmm}:00Z`);
const LIST = 'JN1, 14 Midmoor Road, SW12 0EN, AM\nJN2, 3 Ramsden Road, SW12 8QX, AM\nJN3, 22 Nightingale Lane, SW12 8TB, PM';
const ON = { todayHome: true, appLayout: true, routeDay: true, bookIt: true, contractWork: true, bigJobAlert: true };
let db: Db; let p: Providers; let eng: Engineer;
let n = 0;
async function add(e: Partial<typeof enquiries.$inferInsert> = {}) {
  n++;
  const [row] = await withTenant(db, eng.id, (tx) => tx.insert(enquiries).values({
    engineerId: eng.id, source: 'call', urgency: 3, phoneKind: 'mobile', customerPhone: `+4477009003${String(n).padStart(2, '0')}`, installToken: `td${n}-${Math.random()}`, createdAt: at('08:00').now(), ...e,
  }).returning());
  return row;
}
const withFlags = (features: Record<string, boolean>) => insertEngineer(db, { basePostcode: 'SE12 8AA', settings: { features } });
beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
  p = createFakeProviders(db);
  eng = await withFlags(ON);
});

describe('where the app opens', () => {
  it('Today with the flag on (it needs the five-tab layout), otherwise the Inbox as before', async () => {
    expect(appHome(eng)).toBe('/inbox/today');
    expect(todayHomeOn(await withFlags({ ...ON, todayHome: false }))).toBe(false);
    expect(appHome(await withFlags({ ...ON, todayHome: false }))).toBe('/inbox');
    expect(appHome(await withFlags({ ...ON, appLayout: false }))).toBe('/inbox');
    expect(appHome(null)).toBe('/inbox');
  });
});

describe('the contract list on Today', () => {
  it('no list today: ask for one – a list for another day doesn’t count', async () => {
    await createRouteDay(db, eng, { text: LIST, day: '2026-12-16' }, at('08:00'));
    expect((await todayView(db, p, eng, at('08:30'))).contract).toEqual({ state: 'none' });
  });

  it('Route day off: no contract block at all, not even an invitation', async () => {
    eng = await withFlags({ ...ON, routeDay: false });
    expect((await todayView(db, p, eng, at('08:30'))).contract).toBeNull();
  });

  it('under way: the same next stop as the list itself, with progress, AMs left and the time to 1pm', async () => {
    const d = await createRouteDay(db, eng, { text: LIST, day: DAY, title: 'Balham' }, at('08:00'));
    const first = (await runView(db, p, eng, d.id, at('09:00')))!.next!;
    await markStop(db, p, eng, first.id, { status: 'done' }, at('11:40'));
    const c = (await todayView(db, p, eng, at('11:50'))).contract;
    const next = (await runView(db, p, eng, d.id, at('11:50')))!.next!;
    expect(c).toMatchObject({ state: 'going', id: d.id, title: 'Balham', address: next.address, slot: next.slot, driveMinutes: next.plan!.legMinutes, total: 3, done: 1, noAccess: 0, left: 2, amLeft: 1, minutesToOne: 70, others: [] });
  });

  it('the time to 1pm is only given when it helps: not after 1pm, and not with no AMs left', async () => {
    const d = await createRouteDay(db, eng, { text: LIST, day: DAY }, at('08:00'));
    expect((await todayView(db, p, eng, at('14:00'))).contract).toMatchObject({ amLeft: 2, minutesToOne: null });
    for (const s of (await runView(db, p, eng, d.id, at('09:00')))!.stops.filter((x) => x.slot === 'am')) await markStop(db, p, eng, s.id, { status: 'done' }, at('09:30'));
    expect((await todayView(db, p, eng, at('10:00'))).contract).toMatchObject({ amLeft: 0, minutesToOne: null });
  });

  it('finished: what was done, no access, and what it earned; no money when the list has no contract', async () => {
    const k = await saveContract(db, eng, { name: 'Meridian Heating (demo)', cisRate: 20, rates: { lgsr: 2400, service: 2400, repair: 6150, other: 0, noAccess: 0 } });
    const d = await createRouteDay(db, eng, { text: LIST, day: DAY, contractId: k.id }, at('08:00'));
    const stops = (await runView(db, p, eng, d.id, at('09:00')))!.stops;
    await markStop(db, p, eng, stops[0].id, { status: 'done' }, at('09:30'));
    await markStop(db, p, eng, stops[1].id, { status: 'done' }, at('10:30'));
    await markStop(db, p, eng, stops[2].id, { status: 'no_access', reason: 'no_answer' }, at('14:30'));
    expect((await todayView(db, p, eng, at('15:00'))).contract).toMatchObject({ state: 'finished', lists: [{ id: d.id, total: 3, done: 2, noAccess: 1, left: 0, earnedPence: 4800 }] });

    const own = await createRouteDay(db, eng, { text: '9 Lee Road, SE12 8AA', day: '2026-12-16' }, at('08:00'));
    const [only] = (await runView(db, p, eng, own.id, at('09:00', '2026-12-16')))!.stops;
    await markStop(db, p, eng, only.id, { status: 'done' }, at('09:30', '2026-12-16'));
    expect((await todayView(db, p, eng, at('15:00', '2026-12-16'))).contract).toMatchObject({ state: 'finished', lists: [{ earnedPence: null }] });
  });

  it('a list with a stop put off till later isn’t finished', async () => {
    const d = await createRouteDay(db, eng, { text: '9 Lee Road, SE12 8AA', day: DAY }, at('08:00'));
    const [s] = (await runView(db, p, eng, d.id, at('09:00')))!.stops;
    await markStop(db, p, eng, s.id, { status: 'later' }, at('09:30'));
    expect((await todayView(db, p, eng, at('10:00'))).contract).toMatchObject({ state: 'going', left: 1 });
  });

  it('two lists: the one he’s working leads, the other is listed; one finished isn’t "all done"', async () => {
    const a = await createRouteDay(db, eng, { text: LIST, day: DAY, title: 'First' }, at('07:00'));
    const b = await createRouteDay(db, eng, { text: LIST, day: DAY, title: 'Second' }, at('07:30'));
    // Neither started: the first one in.
    expect((await todayView(db, p, eng, at('08:00'))).contract).toMatchObject({ state: 'going', id: a.id, others: [{ id: b.id, title: 'Second', left: 3 }] });
    const bStops = (await runView(db, p, eng, b.id, at('09:00')))!.stops;
    await markStop(db, p, eng, bStops[0].id, { status: 'done' }, at('09:30'));
    expect((await todayView(db, p, eng, at('09:40'))).contract).toMatchObject({ id: b.id, others: [{ id: a.id }] });
    for (const s of bStops.slice(1)) await markStop(db, p, eng, s.id, { status: 'done' }, at('10:30'));
    expect((await todayView(db, p, eng, at('10:40'))).contract).toMatchObject({ state: 'going', id: a.id, others: [{ id: b.id, left: 0, done: 3 }] });
    expect(await listRouteDays(db, eng)).toHaveLength(2);
  });
});

describe('private callers on Today', () => {
  it('a gas smell is pulled out on top; the next three keep the Inbox’s own order; the count is everyone to call back', async () => {
    await add({ customerName: 'Plain Pat', createdAt: at('06:00').now() });
    await add({ customerName: 'Big Bill', jobType: 'install', flags: ['big_job'] });
    await add({ customerName: 'Cold Cara', jobType: 'no_heat', urgency: 1, flags: ['no_heat'] });
    await add({ customerName: 'Later Len', status: 'snoozed', snoozedUntil: at('15:00', '2026-12-16').now() });
    await add({ customerName: 'Frail Fay', flags: ['vulnerable'] });
    const gas = await add({ customerName: 'Gus Leak', urgency: 1, flags: ['gas_smell'] });
    const v = await todayView(db, p, eng, at('09:00'));
    expect(v.gas.map((r) => r.id)).toEqual([gas.id]);
    expect(v.callers.total).toBe(5);
    expect(v.callers.rows).toHaveLength(FIRST_CALLERS);
    const inbox = groupInbox(await listInbox(db, eng.id, at('09:00'), { withWaiting: true })).flatMap((g) => g.items.map((i) => i.name));
    expect(v.callers.rows.map((r) => r.name)).toEqual(inbox.slice(1, 1 + FIRST_CALLERS));
    expect(v.callers.rows.map((r) => r.name)).toEqual(['Frail Fay', 'Cold Cara', 'Big Bill']);
  });

  it('someone urgent he put off with Later is left out of the three, as they are out of the count', async () => {
    await add({ customerName: 'Put-off Pru', flags: ['vulnerable'], status: 'snoozed', snoozedUntil: at('15:00', '2026-12-16').now() });
    await add({ customerName: 'Plain Pat' });
    const { total, rows } = (await todayView(db, p, eng, at('09:00'))).callers;
    expect([total, rows.map((r) => r.name)]).toEqual([1, ['Plain Pat']]);
  });

  it('a gas smell put off till later still shows', async () => {
    await add({ flags: ['gas_smell'], status: 'snoozed', snoozedUntil: at('15:00', '2026-12-16').now() });
    expect((await todayView(db, p, eng, at('09:00'))).gas).toHaveLength(1);
  });

  it('says "texted back" only for callers whose text really went', async () => {
    await add({ customerName: 'Texted', createdAt: at('07:00').now(), ackSentAt: at('08:01').now() });
    await add({ customerName: 'Landline', phoneKind: 'landline' });
    const rows = (await todayView(db, p, eng, at('09:00'))).callers.rows;
    expect(rows.map((r) => [r.name, r.textedBack])).toEqual([['Texted', true], ['Landline', false]]);
  });

  it('nobody waiting, and looking at Today doesn’t mark the callers as seen', async () => {
    expect((await todayView(db, p, eng, at('09:00'))).callers).toEqual({ total: 0, newCount: 0, rows: [] });
    await add();
    expect((await todayView(db, p, eng, at('09:00'))).callers.newCount).toBe(1);
    expect((await todayView(db, p, eng, at('09:01'))).callers.newCount).toBe(1);
    const [row] = await db.select().from(engineers).where(eq(engineers.id, eng.id));
    expect(row.lastSeenAt).toBeNull();
  });
});

describe('his own booked jobs on Today', () => {
  const book = async (name: string, time: string, day = DAY) => {
    const e = await add({ customerName: name, status: 'booked' });
    await withTenant(db, eng.id, (tx) => tx.insert(bookings).values({ engineerId: eng.id, enquiryId: e.id, bookedDate: day, slot: 'exact', exactTime: time, startAt: new Date(`${day}T${time}:00Z`), endAt: new Date(`${day}T${time}:59Z`) }));
  };
  it('counts today’s and names the next one; none today → left out', async () => {
    await book('Tomorrow Tom', '09:00', '2026-12-16');
    expect((await todayView(db, p, eng, at('09:00'))).jobs).toBeNull();
    await book('Early Eve', '09:00');
    await book('Late Lou', '14:15');
    expect((await todayView(db, p, eng, at('08:00'))).jobs).toMatchObject({ day: DAY, count: 2, next: { name: 'Early Eve' } });
    expect((await todayView(db, p, eng, at('12:00'))).jobs).toMatchObject({ count: 2, next: { name: 'Late Lou' } });
    expect((await todayView(db, p, eng, at('19:00'))).jobs).toMatchObject({ count: 2, next: null });
  });
});
