import { describe, expect, it } from 'vitest';
import { bestOrder, estimateMinutes, routeLegs, spread, straightKm } from '@/domain/route';

const lee = { lat: 51.4486, lng: 0.0106 }, eltham = { lat: 51.4504, lng: 0.0526 };

describe('route maths', () => {
  it('straight-line km and the "about" estimate', () => {
    expect(straightKm(lee, eltham)).toBeCloseTo(2.92, 1);
    expect(estimateMinutes(lee, eltham)).toBe(8); // 2.92 × 1.4 / 32 × 60 = 7.7 → 8
    expect(estimateMinutes(lee, lee)).toBe(3);
  });

  it('nearest-next order from home, and the legs in that order', () => {
    const g = [[null, 10, 2], [10, null, 9], [2, 9, null]];
    expect(bestOrder(g)).toEqual([0, 2, 1]);
    expect(routeLegs([0, 2, 1], g, false)).toEqual({ legs: [{ from: 0, to: 2, minutes: 2, estimated: false }, { from: 2, to: 1, minutes: 9, estimated: false }], total: 11, complete: true });
  });

  it('a leg with no time makes the total incomplete', () => {
    expect(routeLegs([0, 1], [[null, null], [null, null]], true).complete).toBe(false);
  });

  it('2-opt finds a shorter order than nearest-next', () => {
    // From home the nearest is 1, but 1 → 2 → 3 is long; 2 → 1 → 3 is better overall.
    const g = [
      [null, 5, 6, 30],
      [5, null, 4, 5],
      [6, 4, null, 30],
      [30, 5, 30, null],
    ];
    const order = bestOrder(g);
    expect(order[0]).toBe(0);
    expect(routeLegs(order, g, false).total).toBe(15);
  });

  it('locked stops keep their places', () => {
    const g = [[null, 10, 2], [10, null, 9], [2, 9, null]];
    expect(bestOrder(g, new Set([1]))).toEqual([0, 1, 2]);
  });

  it('pins at the same postcode are nudged apart, others stay put', () => {
    const [a, b, c] = spread([lee, lee, eltham]);
    expect(a).not.toEqual(b);
    expect(straightKm(a, b)).toBeLessThan(0.05);
    expect(c).toEqual(eltham);
    expect(spread([lee, lee])[0]).not.toEqual(spread([lee, lee])[1]);
  });
});
