import { beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { routeStops, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { ADDRESS_REMOVED, ROUTE_STOP_RETENTION_DAYS } from '@/domain/retention';
import { runRouteRetention } from '@/server/digest';
import { earlierNoAccess, payWeeks, saveContract } from '@/server/contracts';
import { copyRouteDay, createRouteDay, markStop, routeDayCsv, runView } from '@/server/route-day';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
const DAY = '2026-12-10';
const THEN = fixedClock(`${DAY}T10:00:00Z`);
const D90 = fixedClock('2027-03-10T09:00:00Z');
const D91 = fixedClock('2027-03-11T09:00:00Z');
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array(200).fill(1)]);
const stopsOf = (dayId: string) => withTenant(db, eng.id, (tx) => tx.select().from(routeStops).where(eq(routeStops.dayId, dayId)).orderBy(asc(routeStops.position)));
const RATES = { lgsr: 2400, service: 2400, repair: 6150, other: 0, noAccess: 500 };

beforeEach(async () => {
  db = await createTestDb();
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { features: { routeDay: true, contractWork: true } } as never);
});

async function oldList() {
  const c = await saveContract(db, eng, { name: 'Meridian Heating', cisRate: 20, rates: RATES });
  const d = await createRouteDay(db, eng, { text: 'J1, 8 Ash Close, SE12 8QQ\nJ2, 9 Ash Close, SE12 8QQ', day: DAY, contractId: c.id }, THEN);
  const [one, two] = await stopsOf(d.id);
  await markStop(db, p, eng, one.id, { status: 'done' }, THEN);
  const na = await markStop(db, p, eng, two.id, { status: 'no_access', reason: 'card_left', note: 'Mrs Jones was out', photos: [{ data: JPG, type: 'image/jpeg' }] as never }, THEN);
  return { c, d, photo: na.photoKeys[0] };
}

describe(`route day lists after ${ROUTE_STOP_RETENTION_DAYS} days`, () => {
  it('keeps everything up to the limit', async () => {
    await oldList();
    expect(await runRouteRetention(db, p, D90)).toBe(0);
  });

  it('removes address, postcode, note and photos; keeps status, reason, times, pay and the week’s totals', async () => {
    const { c, d, photo } = await oldList();
    const before = await stopsOf(d.id);
    const weeks = await payWeeks(db, eng, c);
    expect(await p.files.get(photo)).not.toBeNull();
    expect(await runRouteRetention(db, p, D91)).toBe(2);
    expect(await p.files.get(photo)).toBeNull();
    expect(await stopsOf(d.id)).toEqual(before.map((s) => ({ ...s, address: ADDRESS_REMOVED, postcode: null, note: null, photoKeys: [] })));
    expect(await payWeeks(db, eng, c)).toEqual(weeks);
    expect(weeks[0]).toMatchObject({ done: 1, noAccess: 1, gross: 2900 });
    expect(await runRouteRetention(db, p, D91)).toBe(0);
  });

  it('the list still opens, and its download doesn’t claim there were no photos', async () => {
    const { d } = await oldList();
    await runRouteRetention(db, p, D91);
    expect((await runView(db, p, eng, d.id, D91))!.counts).toMatchObject({ total: 2, done: 1, noAccess: 1 });
    const { csv } = (await routeDayCsv(db, eng, d.id))!;
    expect(csv).toContain('No access,Card left,,2026-12-10 10:00,\r\n');
    expect(csv).not.toMatch(/Ash Close|Jones/);
  });

  it('a cleared visit never counts against another address, and a cleared list can’t be started again', async () => {
    const { d } = await oldList();
    await runRouteRetention(db, p, D91);
    const again = await createRouteDay(db, eng, { text: '9 Ash Close, SE12 8QQ', day: '2027-03-11' }, D91);
    expect((await earlierNoAccess(db, eng, [...(await stopsOf(again.id)), ...(await stopsOf(d.id))])).size).toBe(0);
    await expect(copyRouteDay(db, eng, d.id, D91)).rejects.toThrow(/removed after 90 days/);
  });
});
