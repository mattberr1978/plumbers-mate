import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { enquiries, routeDays, routeStops, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { payWeeks, saveContract } from '@/server/contracts';
import { createRouteDay, markStop } from '@/server/route-day';
import { callersWaiting, dropMovedCopy, getTally, listsByWeek, movedOn, moveUndone, nextWorkingDay, priceFinished, undoMove } from '@/server/tally';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
const FLAGS = { routeDay: true, contractWork: true, dayTally: true };
const RATES = { lgsr: 2400, service: 2400, repair: 6150, other: 0, noAccess: 0 };
const THU = fixedClock('2026-12-17T13:15:00Z');
const LIST = 'JN1001, 4 Elm Road, SE12 9XX, AM\nJN1002, 8 Ash Close, SE12 8QQ, AM\nJN1003, 3 Lee Road, SE12 8AA, PM, repair\nJN1004, 5 Lee Road, SE12 8AA, PM';

beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: FLAGS } });
});

const stopsOf = async (dayId: string) => (await db.select().from(routeStops)).filter((s) => s.dayId === dayId).sort((a, b) => a.position - b.position);
const daysOf = async () => (await db.select().from(routeDays)).sort((a, b) => a.day.localeCompare(b.day));
/** First done, second no access, two not reached. */
async function dayUnderWay(rates = RATES) {
  const c = await saveContract(db, eng, { name: 'Meridian', cisRate: 20, rates });
  const d = await createRouteDay(db, eng, { text: LIST, day: '2026-12-17', contractId: c.id }, THU);
  const s = await stopsOf(d.id);
  await markStop(db, p, eng, s[0].id, { status: 'done' }, THU);
  await markStop(db, p, eng, s[1].id, { status: 'no_access' }, THU);
  return { c, d, s };
}

describe('the tally', () => {
  it('totals and pay come from the finished stops; one-tap no access is "No answer" with the time', async () => {
    const { d } = await dayUnderWay();
    const v = (await getTally(db, eng, d.id, THU))!;
    expect(v.tally).toMatchObject({ total: 4, pay: { gross: 2400, cis: 480, net: 1920 } });
    expect(v.tally.noAccess[0]).toMatchObject({ reason: 'No answer', finishedAt: THU.now() });
    expect(v).toMatchObject({ toMove: 2, moved: null, moveTo: '2026-12-18' });
  });

  it('is nothing to another engineer, or with the feature off', async () => {
    const { d } = await dayUnderWay();
    expect(await getTally(db, await insertEngineer(db, { settings: { features: FLAGS } }), d.id, THU)).toBeNull();
    const off = { ...eng, settings: { ...eng.settings, features: { ...FLAGS, dayTally: false } } };
    expect(await getTally(db, off, d.id, THU)).toBeNull();
    await expect(moveUndone(db, off, d.id, THU)).rejects.toThrow(/switched off/);
  });

  it('adding the reason later keeps the time he was at the door', async () => {
    const { s } = await dayUnderWay();
    const later = await markStop(db, p, eng, s[1].id, { status: 'no_access', reason: 'card_left' }, fixedClock('2026-12-17T16:00:00Z'));
    expect(later).toMatchObject({ reason: 'card_left', finishedAt: THU.now() });
  });

  it('rates added after the work was done price it, in the tally and the pay weeks', async () => {
    const { c, d } = await dayUnderWay({ lgsr: 0, service: 0, repair: 0, other: 0, noAccess: 0 });
    expect((await getTally(db, eng, d.id, THU))!.tally).toMatchObject({ pay: null, ratesMissing: true });
    const now = await saveContract(db, eng, { id: c.id, name: c.name, cisRate: 20, rates: RATES });
    await priceFinished(db, eng, now);
    expect((await getTally(db, eng, d.id, THU))!.tally.pay).toMatchObject({ gross: 2400 });
    expect((await payWeeks(db, eng, now))[0].gross).toBe(2400);
  });

  it('lists a contract\'s days by week', async () => {
    const { c, d } = await dayUnderWay();
    expect([...(await listsByWeek(db, eng, c.id))]).toEqual([['2026-12-14', [{ id: d.id, day: '2026-12-17' }]]]);
  });
});

describe('finish early', () => {
  it('moves the undone ones to the next working day; the original still says not done; tapping twice adds nothing', async () => {
    const { c, d } = await dayUnderWay();
    const [a, b] = await Promise.all([moveUndone(db, eng, d.id, THU), moveUndone(db, eng, d.id, THU)]);
    expect(a).toMatchObject({ day: '2026-12-18', count: 2 });
    expect(b).toEqual(a);
    expect(await moveUndone(db, eng, d.id, fixedClock('2026-12-18T00:05:00Z'))).toEqual(a);
    const days = await daysOf();
    expect(days.map((x) => [x.day, x.contractId])).toEqual([['2026-12-17', c.id], ['2026-12-18', c.id]]);
    expect((await stopsOf(days[1].id)).map((s) => [s.ref, s.slot, s.jobType, s.status, s.payPence])).toEqual([['JN1003', 'pm', 'repair', 'todo', null], ['JN1004', 'pm', 'lgsr', 'todo', null]]);
    const v = (await getTally(db, eng, d.id, THU))!;
    expect([v.tally.notDone.length, v.toMove, v.moved?.count]).toEqual([2, 0, 2]);
  });

  it('joins the list already there for the same contract, after its own stops', async () => {
    const { c, d } = await dayUnderWay();
    const next = await createRouteDay(db, eng, { text: 'JN2000, 1 High Road, SE12 8AA', day: '2026-12-18', contractId: c.id }, THU);
    await createRouteDay(db, eng, { text: '9 Own Road, SE12 8AA', day: '2026-12-18' }, THU);
    expect(await moveUndone(db, eng, d.id, THU)).toMatchObject({ dayId: next.id, count: 2 });
    expect((await stopsOf(next.id)).map((s) => s.ref)).toEqual(['JN2000', 'JN1003', 'JN1004']);
    await undoMove(db, eng, d.id);
    expect((await stopsOf(next.id)).map((s) => s.ref)).toEqual(['JN2000']); // his own list stays
  });

  it('undo takes them off and removes the list made for them, and he can move them again', async () => {
    const { d } = await dayUnderWay();
    await moveUndone(db, eng, d.id, THU);
    await undoMove(db, eng, d.id);
    expect(await daysOf()).toHaveLength(1);
    expect((await getTally(db, eng, d.id, THU))!).toMatchObject({ toMove: 2, moved: null });
    expect(await moveUndone(db, eng, d.id, THU)).toMatchObject({ count: 2 });
  });

  it('one he does after all comes off the later list', async () => {
    const { d, s } = await dayUnderWay();
    const to = (await moveUndone(db, eng, d.id, THU))!;
    await markStop(db, p, eng, s[2].id, { status: 'done' }, THU);
    await dropMovedCopy(db, eng, s[2]);
    expect((await stopsOf(to.dayId)).map((x) => x.ref)).toEqual(['JN1004']);
    expect(await movedOn(db, eng, await stopsOf(d.id))).toMatchObject({ count: 1 });
  });

  it('one already finished on the later list survives an undo', async () => {
    const { d } = await dayUnderWay();
    const to = (await moveUndone(db, eng, d.id, THU))!;
    const [x] = await stopsOf(to.dayId);
    await markStop(db, p, eng, x.id, { status: 'done' }, THU);
    await undoMove(db, eng, d.id);
    expect((await stopsOf(to.dayId)).map((s) => s.ref)).toEqual(['JN1003']);
  });

  it('another engineer can\'t move them', async () => {
    const { d } = await dayUnderWay();
    await expect(moveUndone(db, await insertEngineer(db, { settings: { features: FLAGS } }), d.id, THU)).rejects.toThrow(/not found/);
  });

  it('the next working day skips weekends, bank holidays and time away, and is never in the past', () => {
    const s = { workdays: [1, 2, 3, 4, 5], away: null };
    expect(nextWorkingDay('2026-12-24', '2026-12-24', s)).toBe('2026-12-29'); // Christmas, weekend, bank holiday Monday
    expect(nextWorkingDay('2026-12-18', '2026-12-18', { ...s, workdays: [1, 2, 3, 4, 5, 6] })).toBe('2026-12-19');
    expect(nextWorkingDay('2026-12-10', '2026-12-17', s)).toBe('2026-12-17');
    expect(nextWorkingDay('2026-12-14', '2026-12-14', { ...s, away: { until: '2026-12-17' } })).toBe('2026-12-17');
    expect(nextWorkingDay('2026-12-14', '2026-12-14', { ...s, workdays: [] })).toBe('2026-12-15');
  });
});

describe('ring back', () => {
  it('counts the private callers waiting, gas smell first, with the first few\'s numbers', async () => {
    const row = (over: Partial<typeof enquiries.$inferInsert>) => ({ engineerId: eng.id, source: 'call' as const, urgency: 3, phoneKind: 'mobile' as const, installToken: crypto.randomUUID(), createdAt: new Date('2026-12-17T09:00:00Z'), ...over });
    expect(await callersWaiting(db, eng, THU, 3)).toEqual({ count: 0, gas: false, top: [] });
    await db.insert(enquiries).values([
      row({ customerName: 'Ann', customerPhone: '+447700900301' }),
      row({ customerName: 'Bob', customerPhone: '+447700900302', status: 'done' }),
      row({ customerName: 'Cat', customerPhone: '+447700900303', status: 'snoozed', snoozedUntil: new Date('2026-12-20T09:00:00Z') }),
      row({ customerName: 'Dee', customerPhone: '+447700900304', flags: ['gas_smell'] }),
    ]);
    const w = await callersWaiting(db, eng, THU, 1);
    expect(w).toMatchObject({ count: 2, gas: true, top: [{ name: 'Dee', phone: '+447700900304' }] });
  });
});
