import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { routeStops, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { FEATURES } from '@/domain/features';
import { cisMonths, earlierNoAccess, getContract, listContracts, payWeeks, recordPayment, saveContract } from '@/server/contracts';
import { createRouteDay, markStop, routeDayCsv } from '@/server/route-day';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
const FLAGS = { routeDay: true, contractWork: true };
const RATES = { lgsr: 2400, service: 2400, repair: 6150, other: 0, noAccess: 0 };
const THU = fixedClock('2026-12-17T10:00:00Z');
const LIST = 'JN1001, 4 Elm Road, SE12 9XX, AM, LGSR\nJN1002, 8 Ash Close, SE12 8QQ, AM, 07700 900123\nJN1003, 3 Lee Road, SE12 8AA, PM, repair';

beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: FLAGS } });
});

const stopsOf = async (dayId: string) => (await db.select().from(routeStops)).filter((s) => s.dayId === dayId).sort((a, b) => a.position - b.position);

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.contractWork).toMatchObject({ demo: true, live: false });
});

describe('contracts', () => {
  it('saves a contract with CIS and rates, and refuses nonsense', async () => {
    const c = await saveContract(db, eng, { name: ' T Brown ', cisRate: 20, rates: RATES });
    expect(c).toMatchObject({ name: 'T Brown', cisRate: 20, rates: RATES, active: true });
    await expect(saveContract(db, eng, { name: '', cisRate: 20, rates: RATES })).rejects.toThrow(/name/);
    await expect(saveContract(db, eng, { name: 'X', cisRate: 25, rates: RATES })).rejects.toThrow(/CIS/);
    await expect(saveContract(db, eng, { name: 'X', cisRate: 20, rates: { ...RATES, lgsr: -1 } })).rejects.toThrow(/Rates/);
    expect((await listContracts(db, eng)).map((x) => x.name)).toEqual(['T Brown']);
  });

  it('another engineer can\'t see or use it', async () => {
    const c = await saveContract(db, eng, { name: 'T Brown', cisRate: 20, rates: RATES });
    const other = await insertEngineer(db, { settings: { features: FLAGS } });
    expect(await getContract(db, other, c.id)).toBeNull();
    expect(await listContracts(db, other)).toEqual([]);
  });

  it('a contract list: job types from the lines, no phone numbers kept, each finished stop priced at the contract\'s rates', async () => {
    const c = await saveContract(db, eng, { name: 'T Brown', cisRate: 20, rates: RATES });
    const day = await createRouteDay(db, eng, { text: LIST, day: '2026-12-17', contractId: c.id, jobType: 'lgsr' }, THU);
    expect(day).toMatchObject({ contractId: c.id, title: 'T Brown' });
    const [a, b, r] = await stopsOf(day.id);
    expect([a.jobType, b.jobType, r.jobType]).toEqual(['lgsr', 'lgsr', 'repair']);
    expect(b.address).not.toMatch(/07700/);
    await markStop(db, p, eng, a.id, { status: 'done' }, THU);
    await markStop(db, p, eng, b.id, { status: 'no_access', reason: 'card_left' }, THU);
    await markStop(db, p, eng, r.id, { status: 'done' }, THU);
    expect((await stopsOf(day.id)).map((s) => s.payPence)).toEqual([2400, 0, 6150]);
    await markStop(db, p, eng, a.id, { status: 'todo' }, THU); // undo
    expect((await stopsOf(day.id))[0].payPence).toBeNull();
    expect((await routeDayCsv(db, eng, day.id))!.csv.split('\r\n')[0]).toContain('Job');
  });

  it('a list with no contract is never priced', async () => {
    const day = await createRouteDay(db, eng, { text: LIST, day: '2026-12-17' }, THU);
    const [a] = await stopsOf(day.id);
    await markStop(db, p, eng, a.id, { status: 'done' }, THU);
    expect((await stopsOf(day.id))[0].payPence).toBeNull();
  });
});

describe('pay check', () => {
  it('each week: visits, gross, CIS and what should arrive; a payment under that is flagged short', async () => {
    const c = await saveContract(db, eng, { name: 'T Brown', cisRate: 20, rates: RATES });
    const day = await createRouteDay(db, eng, { text: LIST, day: '2026-12-17', contractId: c.id }, THU);
    for (const s of await stopsOf(day.id)) await markStop(db, p, eng, s.id, { status: s.position === 1 ? 'no_access' : 'done' }, THU);
    let [w] = await payWeeks(db, eng, c);
    expect(w).toMatchObject({ weekStart: '2026-12-14', done: 2, noAccess: 1, gross: 8550, cis: 1710, net: 6840, gap: null, short: false });
    await recordPayment(db, eng, c, { weekStart: '2026-12-14', amount: 4920, receivedOn: '2026-12-24' });
    [w] = await payWeeks(db, eng, c);
    expect(w).toMatchObject({ received: 4920, gap: -1920, short: true });
    await recordPayment(db, eng, c, { weekStart: '2026-12-14', amount: 1920, receivedOn: '2026-12-31', note: 'the repair' });
    [w] = await payWeeks(db, eng, c);
    expect(w).toMatchObject({ received: 6840, gap: 0, short: false });
    // CIS by tax month (6 Dec – 5 Jan): £68.40 paid → £17.10 taken.
    expect(cisMonths([w], 20)).toEqual([{ from: '2026-12-06', to: '2027-01-05', paid: 6840, cis: 1710 }]);
  });

  it('refuses a payment for a day that isn\'t a Monday, or a nonsense amount', async () => {
    const c = await saveContract(db, eng, { name: 'T Brown', cisRate: 20, rates: RATES });
    await expect(recordPayment(db, eng, c, { weekStart: '2026-12-17', amount: 100, receivedOn: '2026-12-24' })).rejects.toThrow(/week/);
    await expect(recordPayment(db, eng, c, { weekStart: '2026-12-14', amount: 0, receivedOn: '2026-12-24' })).rejects.toThrow(/amount/);
  });
});

describe('no-access attempts', () => {
  it('a later visit to the same address knows the earlier no-access dates', async () => {
    const c = await saveContract(db, eng, { name: 'T Brown', cisRate: 20, rates: RATES });
    const d1 = await createRouteDay(db, eng, { text: '8 Ash Close, SE12 8QQ', day: '2026-12-10', contractId: c.id }, THU);
    await markStop(db, p, eng, (await stopsOf(d1.id))[0].id, { status: 'no_access' }, THU);
    const d2 = await createRouteDay(db, eng, { text: '8 Ash Close, Lee, SE12 8QQ\n9 Ash Close, SE12 8QQ', day: '2026-12-17', contractId: c.id }, THU);
    const stops = await stopsOf(d2.id);
    const tried = await earlierNoAccess(db, eng, stops);
    expect(tried.get(stops[0].id)).toEqual(['2026-12-10']);
    expect(tried.has(stops[1].id)).toBe(false); // the house next door
  });
});
