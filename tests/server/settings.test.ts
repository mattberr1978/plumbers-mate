import { describe, it, expect, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type Db } from '@/db/client';
import { engineers, type Engineer } from '@/db/schema';
import { fixedClock } from '@/domain/time';
import { callStatus } from '@/domain/availability';
import { saveHours, setOverride, setAway, hoursFormFrom } from '@/server/settings';
import { insertEngineer } from '../helpers';

let db: Db; let eng: Engineer;
beforeEach(async () => { db = await createTestDb(); eng = await insertEngineer(db); });
const settings = async () => (await db.select().from(engineers).where(eq(engineers.id, eng.id)))[0].settings;

const weekday = { on: true, from: '15:00', to: '19:00' };
const off = { on: false, from: '09:00', to: '17:00' };
const form = (over: Record<string, unknown> = {}) => ({
  days: [off, weekday, weekday, weekday, weekday, weekday, { on: true, from: '09:00', to: '13:00' }],
  ringThrough: true, ringSeconds: 20, digestTime: '15:00', urgentAlert: true, ...over,
});

describe('saveHours', () => {
  it('saves weekly hours and derives workdays and usual start', async () => {
    expect(await saveHours(db, eng.id, form())).toEqual({ ok: true });
    const s = await settings();
    expect(s.answeringHours).toEqual([{ days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' }, { days: [6], from: '09:00', to: '13:00' }]);
    expect(s.workdays).toEqual([1, 2, 3, 4, 5, 6]);
    expect(s.callbackFrom).toBe('15:00');
    expect(callStatus(new Date('2026-12-05T10:00:00Z'), s).reason).toBe('hours');
  });

  it('round-trips through the form', async () => {
    await saveHours(db, eng.id, form());
    expect(hoursFormFrom(await settings())).toMatchObject(form());
  });

  it('rejects bad input and saves nothing', async () => {
    const before = await settings();
    const bad = form();
    (bad.days as unknown[])[3] = { on: true, from: '19:00', to: '15:00' };
    const r1 = await saveHours(db, eng.id, bad);
    expect(r1.ok).toBe(false);
    expect(!r1.ok && r1.errors['days.3']).toMatch(/finish time must be after/i);
    const r2 = await saveHours(db, eng.id, form({ digestTime: '25:00' }));
    expect(r2.ok).toBe(false);
    const r3 = await saveHours(db, eng.id, form({ ringSeconds: 5 }));
    expect(!r3.ok && r3.errors.ringSeconds).toBeTruthy();
    expect(await settings()).toEqual(before);
  });

  it('the Hours page and the Alerts page each save only their own part', async () => {
    await saveHours(db, eng.id, form());
    await saveHours(db, eng.id, { days: form().days.map(() => off) });
    let s = await settings();
    expect(s.workdays).toEqual([]);
    expect([s.ringSeconds, s.digestTime, s.urgentAlert]).toEqual([20, '15:00', true]);
    await saveHours(db, eng.id, { ringThrough: false, ringSeconds: 30, digestTime: '18:00', urgentAlert: false });
    s = await settings();
    expect(s.workdays).toEqual([]);
    expect([s.ringThrough, s.ringSeconds, s.digestTime, s.urgentAlert]).toEqual([false, 30, '18:00', false]);
  });
});

describe('overrides and away', () => {
  it('busy lasts until midnight then expires', async () => {
    await setOverride(db, eng.id, 'busy', fixedClock('2026-12-02T23:50:00Z'));
    const s = await settings();
    expect(callStatus(new Date('2026-12-02T23:55:00Z'), s).reason).toBe('busy');
    expect(callStatus(new Date('2026-12-03T10:00:00Z'), s).reason).toBe('outside');
    await setOverride(db, eng.id, 'normal', fixedClock('2026-12-03T10:00:00Z'));
    expect((await settings()).override).toBeNull();
  });

  it('away must be after today; null clears it', async () => {
    const clock = fixedClock('2026-12-02T10:00:00Z');
    expect(await setAway(db, eng.id, '2026-12-02', clock)).toEqual({ ok: false, error: 'Pick a date after today' });
    expect(await setAway(db, eng.id, 'nonsense', clock)).toEqual({ ok: false, error: 'Pick a date after today' });
    expect(await setAway(db, eng.id, '2026-12-08', clock)).toEqual({ ok: true });
    expect((await settings()).away).toEqual({ until: '2026-12-08' });
    await setAway(db, eng.id, null, clock);
    expect((await settings()).away).toBeNull();
  });
});

describe('ready-made hours', () => {
  it('one tap sets weekdays plus Saturday morning', async () => {
    const { savePreset } = await import('@/server/settings');
    await savePreset(db, eng.id, 'weekdays_sat');
    const s = await settings();
    expect(s.workdays).toEqual([1, 2, 3, 4, 5, 6]);
    expect(callStatus(new Date('2026-12-05T10:00:00Z'), s).reason).toBe('hours');
  });
});
