import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { routeStops, type Engineer } from '@/db/schema';
import { ADDRESS_REMOVED } from '@/domain/retention';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { createRouteDay, listRouteDays, markStop } from '@/server/route-day';
import { getTally, moveUndone, undoMove } from '@/server/tally';
import { listHome, todayView } from '@/server/today';
import { insertEngineer } from '../helpers';

// Where the contract-day features meet: Today, the list, the tally and the 90-day clear-out.
let db: Db; let p: Providers; let eng: Engineer;
const NOW = fixedClock('2026-12-17T13:15:00Z');
const FLAGS = { routeDay: true, contractWork: true, dayTally: true, listCheck: true, todayHome: true, appLayout: true };
const LIST = 'JN1001, 4 Elm Road, SE12 9XX, AM\nJN1002, 8 Ash Close, SE12 8QQ, AM\nJN1003, 3 Lee Road, SE12 8AA, PM';

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: FLAGS } });
});
const stops = (dayId: string) => db.select().from(routeStops).where(eq(routeStops.dayId, dayId));

describe('the contract day, joined up', () => {
  it('jobs moved on with Finish early stop counting as to go, and Today says the list is finished', async () => {
    const d = await createRouteDay(db, eng, { text: LIST, day: '2026-12-17' }, NOW);
    await markStop(db, p, eng, (await stops(d.id))[0].id, { status: 'done' }, NOW);
    expect((await todayView(db, p, eng, NOW)).contract).toMatchObject({ state: 'going', left: 2 });
    await moveUndone(db, eng, d.id, NOW);
    const lists = await listRouteDays(db, eng);
    expect(lists.find((l) => l.id === d.id)?.left).toBe(0);
    expect(lists.find((l) => l.day === '2026-12-18')?.left).toBe(2);
    expect((await todayView(db, p, eng, NOW)).contract).toMatchObject({ state: 'finished' });
    await undoMove(db, eng, d.id);
    expect((await listRouteDays(db, eng)).find((l) => l.id === d.id)?.left).toBe(2);
  });

  it('never moves a stop whose address has been cleared', async () => {
    const d = await createRouteDay(db, eng, { text: LIST, day: '2026-12-17' }, NOW);
    await db.update(routeStops).set({ address: ADDRESS_REMOVED, postcode: null }).where(eq(routeStops.dayId, d.id));
    expect((await getTally(db, eng, d.id, NOW))?.toMove).toBe(0);
    expect(await moveUndone(db, eng, d.id, NOW)).toBeNull();
  });

  it("today's list hangs off Today, other days off the Diary, and everything off the Diary with the flag off", () => {
    expect(listHome(eng, '2026-12-17', '2026-12-17', 'Today')).toEqual({ back: { href: '/inbox/today', label: 'Today' }, tab: 'today' });
    expect(listHome(eng, '2026-12-18', '2026-12-17', 'Fri 18 Dec')).toEqual({ back: { href: '/inbox/jobs/day/2026-12-18', label: 'Fri 18 Dec' }, tab: 'jobs' });
    const off = { ...eng, settings: { ...eng.settings, features: { ...FLAGS, todayHome: false } } };
    expect(listHome(off, '2026-12-17', '2026-12-17', 'Today').tab).toBe('jobs');
  });
});
