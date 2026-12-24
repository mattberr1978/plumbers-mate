import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { routeStops, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { copyRouteDay, createRouteDay, listRouteDays, markStop, routeDayCsv, runView, RouteDayError } from '@/server/route-day';
import { DEMO_ROUTE_LIST } from '@/db/seed-route';
import { insertEngineer } from '../helpers';

let db: Db; let p: Providers; let eng: Engineer;
const at = (hhmm: string, day = '2026-12-15') => fixedClock(`${day}T${hhmm}:00Z`);
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

beforeEach(async () => {
  db = await createTestDb();
  await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
  p = createFakeProviders(db);
  eng = await insertEngineer(db, { basePostcode: 'SE12 8AA', settings: { features: { routeDay: true } } });
});

describe('route day', () => {
  it('a pasted CSV becomes a day; the next stop is an AM, and the order puts every AM before the PMs in the morning', async () => {
    const d = await createRouteDay(db, eng, { text: DEMO_ROUTE_LIST, day: '2026-12-15' }, at('08:00'));
    const v = (await runView(db, p, eng, d.id, at('08:30')))!;
    expect(v.counts).toMatchObject({ total: 28, left: 28, done: 0, amLeft: 15, pmLeft: 13 });
    expect(v.next!.slot).toBe('am');
    const slots = v.order.map((s) => s.slot);
    expect(slots.lastIndexOf('am')).toBeLessThan(slots.indexOf('pm'));
    expect(v.order.every((s) => s.point)).toBe(true);
    expect(v.order[0].plan!.eta).toBeGreaterThanOrEqual(9 * 60);
  });

  it('after each stop the next one is worked out from where Gary is now; Later goes to the end; Undo puts it back', async () => {
    const d = await createRouteDay(db, eng, { text: DEMO_ROUTE_LIST, day: '2026-12-15' }, at('08:00'));
    const v1 = (await runView(db, p, eng, d.id, at('09:00')))!;
    await markStop(db, p, eng, v1.next!.id, { status: 'done' }, at('09:20'));
    const v2 = (await runView(db, p, eng, d.id, at('09:21')))!;
    expect(v2.here).toEqual(v1.next!.point);
    expect(v2.counts.done).toBe(1);
    await markStop(db, p, eng, v2.next!.id, { status: 'later' }, at('09:22'));
    const v3 = (await runView(db, p, eng, d.id, at('09:23')))!;
    expect(v3.order[v3.order.length - 1].id).toBe(v2.next!.id);
    await markStop(db, p, eng, v1.next!.id, { status: 'todo' }, at('09:24'));
    expect((await runView(db, p, eng, d.id, at('09:25')))!.counts.done).toBe(0);
  });

  it('no access keeps the reason, note and photos; bad files are refused', async () => {
    const d = await createRouteDay(db, eng, { text: '14 Midmoor Road, SW12 0EN, AM', day: '2026-12-15' }, at('08:00'));
    const [s] = await db.select().from(routeStops);
    const done = await markStop(db, p, eng, s.id, { status: 'no_access', reason: 'card_left', note: ' Card left ', photos: [{ name: 'door.png', type: 'image/png', data: png }] }, at('09:10'));
    expect(done).toMatchObject({ status: 'no_access', reason: 'card_left', note: 'Card left' });
    expect(done.photoKeys).toHaveLength(1);
    expect(done.photoKeys[0]).toMatch(new RegExp(`^${eng.id}/route/${s.id}/.+\\.png$`));
    await expect(markStop(db, p, eng, s.id, { status: 'no_access', photos: [{ name: 'x.svg', type: 'image/svg+xml', data: png }] }, at('09:11'))).rejects.toThrow(RouteDayError);
    const csv = (await routeDayCsv(db, eng, d.id))!;
    expect(csv.name).toBe('route-2026-12-15.csv');
    expect(csv.csv).toContain('No access,Card left,Card left,2026-12-15 09:10,1');
  });

  it('in the morning, PMs near here or the next stop are flagged "on your way"; after 1pm nothing is', async () => {
    const d = await createRouteDay(db, eng, { text: DEMO_ROUTE_LIST, day: '2026-12-15', startPostcode: 'SW12 0EN' }, at('08:00'));
    const am = (await runView(db, p, eng, d.id, at('09:00')))!;
    expect(am.chance.length).toBeGreaterThan(0);
    expect(am.chance.every((s) => s.slot === 'pm')).toBe(true);
    expect((await runView(db, p, eng, d.id, at('13:30')))!.chance).toHaveLength(0);
  });

  it('empty or huge lists are refused; another engineer cannot see the day; an old list can start again today', async () => {
    await expect(createRouteDay(db, eng, { text: '\n\n' }, at('08:00'))).rejects.toThrow(/No addresses/);
    await expect(createRouteDay(db, eng, { text: Array.from({ length: 81 }, (_, i) => `${i + 1} High St, SW12 0EN`).join('\n') }, at('08:00'))).rejects.toThrow(/most for one day is 80/);
    const d = await createRouteDay(db, eng, { text: DEMO_ROUTE_LIST, day: '2026-12-14' }, at('08:00', '2026-12-14'));
    const other = await insertEngineer(db, { settings: { features: { routeDay: true } } });
    expect(await runView(db, p, other, d.id, at('09:00'))).toBeNull();
    const again = await copyRouteDay(db, eng, d.id, at('07:00'));
    expect(again.day).toBe('2026-12-15');
    expect((await listRouteDays(db, eng)).map((x) => [x.day, x.stops, x.left])).toEqual([['2026-12-15', 28, 28], ['2026-12-14', 28, 28]]);
  });

  it('with road data the order follows the roads (a stop just over the river can be the long way round) and the line follows them too', async () => {
    const d = await createRouteDay(db, eng, { text: 'Across the river, SW12 0EN, AM\nFurther but same side, SW17 7LF, AM', day: '2026-12-15', startPostcode: 'SW18 3DN' }, at('08:00'));
    const geo = { ...p.geo,
      // Road minutes: the first stop is a long way round (no bridge), the second is quick.
      roadMinutes: async (pts: { lat: number; lng: number }[]) => pts.map((a, i) => pts.map((b, j) => (i === j ? null : (i === 1 || j === 1) ? 40 : 8))),
      route: async (pts: { lat: number; lng: number }[]) => ({ legSeconds: pts.slice(1).map(() => 600), line: pts.map((x) => [x.lng, x.lat] as [number, number]).concat([[0, 0]]) }),
    };
    const v = (await runView(db, { ...p, geo }, eng, d.id, at('09:00')))!;
    expect(v.next!.address).toMatch(/Further but same side/);
    expect(v.estimated).toBe(false);
    expect(v.line?.road).toBe(true);
  });

  it('switched off: nothing shows and nothing can be made', async () => {
    const off = await insertEngineer(db, { settings: { features: { routeDay: false } } });
    expect(await listRouteDays(db, off)).toEqual([]);
    await expect(createRouteDay(db, off, { text: '1 High St, SW12 0EN' }, at('08:00'))).rejects.toThrow(/switched off/);
  });
});

describe('tenants’ details are never saved (whatever the flags say)', () => {
  const MESSAGE = 'Hi Gary, jobs for tomorrow:\n\nJB10023\nMrs Jane Sample\n12 Example Road\nSW17 0AA\n07700 900123\nAM\n\nBob Test, 14 Sample Street, SW17 0AB, 07700 900124, PM\n\nThanks';
  for (const listCheck of [true, false]) {
    it(`listCheck ${listCheck ? 'on' : 'off'}: a pasted message saves 2 stops with no name or phone in any column`, async () => {
      const e = await insertEngineer(db, { basePostcode: 'SE12 8AA', settings: { features: { routeDay: true, listCheck } } });
      const d = await createRouteDay(db, e, { text: MESSAGE, title: 'Mrs Sample 07700 900123' }, at('08:00'));
      const rows = await db.select().from(routeStops);
      expect(rows.map((r) => [r.ref, r.address, r.postcode, r.slot])).toEqual([['JB10023', '12 Example Road, SW17 0AA', 'SW17 0AA', 'am'], [null, '14 Sample Street, SW17 0AB', 'SW17 0AB', 'pm']]);
      expect(JSON.stringify([d, rows])).not.toMatch(/Jane|Sample 0|Mrs|Bob|07700/);
    });
  }

  it('the checked list from the browser is cleaned and validated again', async () => {
    await createRouteDay(db, eng, { stops: [
      { ref: 'Jane Sample', address: 'Mrs Jane Sample, 12 Example Road, SW17 0AA, 07700 900123', slot: 'pm', jobType: 'repair' },
      { ref: 'JB2', address: '14 Sample Street, SW17 0AB', slot: 'nonsense', jobType: 'nonsense' },
    ] }, at('08:00'));
    const rows = await db.select().from(routeStops);
    expect(rows.map((r) => [r.ref, r.address, r.postcode, r.slot, r.jobType])).toEqual([[null, '12 Example Road, SW17 0AA', 'SW17 0AA', 'pm', 'repair'], ['JB2', '14 Sample Street, SW17 0AB', 'SW17 0AB', 'any', 'lgsr']]);
    await expect(createRouteDay(db, eng, { stops: [] }, at('08:00'))).rejects.toThrow(/No addresses/);
    await expect(createRouteDay(db, eng, { stops: 'x' }, at('08:00'))).rejects.toThrow(/No addresses/);
    await expect(createRouteDay(db, eng, { stops: Array.from({ length: 81 }, (_, i) => ({ address: `${i + 1} Example Road, SW17 0AA` })) }, at('08:00'))).rejects.toThrow(/81 addresses/);
  });

  it('starting an old list again leaves out a name saved before this was fixed', async () => {
    const d = await createRouteDay(db, eng, { text: '12 Example Road, SW17 0AA, AM' }, at('08:00'));
    await db.update(routeStops).set({ address: 'Mrs Jane Sample, 12 Example Road, SW17 0AA', ref: 'Jane Sample' });
    const c = await copyRouteDay(db, eng, d.id, at('08:00', '2026-12-16'));
    const [row] = (await db.select().from(routeStops)).filter((r) => r.dayId === c.id);
    expect(row).toMatchObject({ ref: null, address: '12 Example Road, SW17 0AA' });
  });
});
