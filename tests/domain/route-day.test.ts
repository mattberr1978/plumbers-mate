import { describe, expect, it } from 'vitest';
import { chanceIt, clockText, parseList, planRest, type PlanStop } from '@/domain/route-day';
import type { Point } from '@/domain/route';

describe('parseList', () => {
  it('reads a pasted list: AM/PM words or 9-1 / 1-6, job numbers at the start, postcodes', () => {
    const got = parseList(`JN482211, 14 Midmoor Road, London SW12 0EN, AM
JN482212	3 Ramsden Road SW12 8QX	1-6
22 Nightingale Lane, SW12 8TB 9-1

Flat 2, 40 Bedford Hill, SW12 9RG, any time`);
    expect(got.map(({ jobType: _j, ...x }) => x)).toEqual([
      { ref: 'JN482211', address: '14 Midmoor Road, London SW12 0EN', postcode: 'SW12 0EN', slot: 'am' },
      { ref: 'JN482212', address: '3 Ramsden Road SW12 8QX', postcode: 'SW12 8QX', slot: 'pm' },
      { ref: null, address: '22 Nightingale Lane, SW12 8TB', postcode: 'SW12 8TB', slot: 'am' },
      { ref: null, address: 'Flat 2, 40 Bedford Hill, SW12 9RG, any time', postcode: 'SW12 9RG', slot: 'any' },
    ]);
  });

  it('reads a CSV with a header row by column', () => {
    const got = parseList('Job No,Address,Postcode,Appointment\n881,"5 Elms Road, Clapham",SW4 9ER,AM 9-1\n882,7 Abbeville Road,SW4 9LA,PM 1-6');
    expect(got.map(({ jobType: _j, ...x }) => x)).toEqual([
      { ref: '881', address: '5 Elms Road, Clapham, SW4 9ER', postcode: 'SW4 9ER', slot: 'am' },
      { ref: '882', address: '7 Abbeville Road, SW4 9LA', postcode: 'SW4 9LA', slot: 'pm' },
    ]);
  });

  it('drops lines with no address', () => {
    expect(parseList('AM\n\n12345\n')).toEqual([]);
  });
});

// A straight line: x = minutes along the road.
const P = (x: number): Point => ({ lat: 0, lng: x });
const minutes = (a: Point, b: Point) => Math.abs(a.lng - b.lng);
const S = (id: string, slot: PlanStop['slot'], x: number | null): PlanStop => ({ id, slot, point: x === null ? null : P(x) });

describe('planRest', () => {
  it('morning: AMs nearest-next out from the start, then the PMs on the way back', () => {
    const stops = [S('pmNear', 'pm', 2), S('am3', 'am', 30), S('am1', 'am', 10), S('pmFar', 'pm', 25), S('am2', 'am', 20)];
    const plan = planRest(P(0), stops, 8 * 60 + 30, minutes, 15);
    expect(plan.map((p) => p.id)).toEqual(['am1', 'am2', 'am3', 'pmFar', 'pmNear']);
    expect(plan[0]).toMatchObject({ eta: 9 * 60 + 10, legMinutes: 10, late: false });
    expect(plan.every((p) => !p.late)).toBe(true);
  });

  it('flags AMs that won\'t be reached by 1pm', () => {
    const stops = Array.from({ length: 12 }, (_, i) => S(`am${i}`, 'am', i * 10));
    const plan = planRest(P(0), stops, 9 * 60, minutes, 15);
    expect(plan.filter((p) => p.late).length).toBeGreaterThan(0);
    expect(plan[0].late).toBe(false);
  });

  it('afternoon: whatever is left, nearest first; open AMs are late', () => {
    const plan = planRest(P(0), [S('pm', 'pm', 20), S('am', 'am', 5)], 14 * 60, minutes, 15);
    expect(plan.map((p) => p.id)).toEqual(['am', 'pm']);
    expect(plan[0].late).toBe(true);
  });

  it('stops with no map point go last', () => {
    expect(planRest(P(0), [S('x', 'am', null), S('a', 'am', 5)], 9 * 60, minutes).map((p) => p.id)).toEqual(['a', 'x']);
  });
});

describe('chanceIt', () => {
  it('PMs within 4 minutes of here or of the next stop', () => {
    expect(chanceIt(P(0), P(10), [S('p1', 'pm', 3), S('p2', 'pm', 13), S('p3', 'pm', 20)], minutes)).toEqual(['p1', 'p2']);
  });
});

it('clockText', () => { expect(clockText(9 * 60 + 5)).toBe('9:05'); expect(clockText(779.6)).toBe('13:00'); });
