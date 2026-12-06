import { describe, it, expect } from 'vitest';
import { planDay, type PlanStop } from '@/domain/day-plan';

// Minutes from base SE12 and between places (symmetrical, simple map).
const M: Record<string, number> = {
  'SE12>SE9': 15, 'SE12>SE13': 12, 'SE12>SE1': 40, 'SE9>SE13': 20, 'SE9>SE1': 45, 'SE13>SE1': 30,
};
const minutes = (a: string, b: string) => (a === b ? 5 : (M[`${a}>${b}`] ?? M[`${b}>${a}`] ?? null));
const stop = (id: string, outcode: string | null, slot: PlanStop['slot'] = 'morning', time: string | null = null): PlanStop => ({ id, outcode, slot, time });

describe('planDay', () => {
  it('puts slot jobs nearest-next from the base and totals the driving', () => {
    const r = planDay('SE12', [stop('far', 'SE1'), stop('near', 'SE13'), stop('mid', 'SE9')], minutes);
    expect(r.order).toEqual(['near', 'mid', 'far']);
    // SE12>SE13 12 + SE13>SE9 20 + SE9>SE1 45
    expect(r.totalMinutes).toBe(77);
    expect(r.changed).toBe(true);
    expect(r.complete).toBe(true);
  });

  it('keeps exact-time jobs where they are and only reorders slot jobs between them', () => {
    const r = planDay('SE12', [stop('far', 'SE1'), stop('near', 'SE13'), stop('ten', 'SE9', 'exact', '10:00'), stop('pm1', 'SE1', 'afternoon'), stop('pm2', 'SE13', 'afternoon')], minutes);
    expect(r.order).toEqual(['near', 'far', 'ten', 'pm2', 'pm1']);
  });

  it('never moves a morning job after an afternoon one', () => {
    const r = planDay('SE12', [stop('am', 'SE1', 'morning'), stop('pm', 'SE13', 'afternoon')], minutes);
    expect(r.order).toEqual(['am', 'pm']);
    expect(r.changed).toBe(false);
  });

  it('leaves jobs with no known place where they are and says the total is not complete', () => {
    const r = planDay('SE12', [stop('a', 'SE1'), stop('x', null), stop('b', 'SE13')], minutes);
    expect(r.order).toEqual(['a', 'x', 'b']);
    expect(r.complete).toBe(false);
  });

  it('handles no jobs and one job', () => {
    expect(planDay('SE12', [], minutes)).toEqual({ order: [], totalMinutes: 0, changed: false, complete: true });
    expect(planDay('SE12', [stop('a', 'SE9')], minutes)).toMatchObject({ order: ['a'], totalMinutes: 15, changed: false });
  });
});
