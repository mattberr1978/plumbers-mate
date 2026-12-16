import { describe, expect, it } from 'vitest';
import { bestSlot, hhmmOf, type DayStop } from '@/domain/slot-suggest';
import type { Point } from '@/domain/route';

// A straight road: lng = minutes along it.
const P = (x: number): Point => ({ lat: 0, lng: x });
const minutes = (a: Point, b: Point) => Math.abs(a.lng - b.lng);
const S = (start: string, end: string, x: number | null, name: string): DayStop => ({ startMin: Number(start.slice(0, 2)) * 60 + Number(start.slice(3)), endMin: Number(end.slice(0, 2)) * 60 + Number(end.slice(3)), point: x === null ? null : P(x), name });

describe('bestSlot', () => {
  it('slots a job in between the two jobs it sits between on the road, after the first and in time for the next', () => {
    const day = [S('09:00', '10:00', 10, 'A'), S('12:00', '13:00', 30, 'B')];
    const s = bestSlot(P(0), day, P(20), 60, minutes)!;
    expect(s).toMatchObject({ after: 'A', before: 'B', extra: 0 });
    expect(hhmmOf(s.startMin)).toBe('10:15'); // 10:00 + 10 min drive, up to the quarter hour
  });

  it('a job past the last stop goes at the end of the day', () => {
    const s = bestSlot(P(0), [S('09:00', '10:00', 10, 'A')], P(40), 60, minutes)!;
    expect(s).toMatchObject({ after: 'A', before: null });
  });

  it('a gap too short for the drive and the job is skipped', () => {
    const day = [S('09:00', '10:00', 10, 'A'), S('10:30', '15:30', 12, 'B')];
    const s = bestSlot(P(0), day, P(11), 60, minutes)!;
    expect(s.after).toBe('B'); // no room between A and B, so after B
    expect(hhmmOf(s.startMin)).toBe('15:45');
  });

  it('a full day gives nothing; a time already gone is not offered', () => {
    expect(bestSlot(P(0), [S('08:00', '17:00', 5, 'All day')], P(5), 60, minutes)).toBeNull();
    const s = bestSlot(P(0), [], P(5), 60, minutes, { notBefore: 14 * 60 + 5 })!;
    expect(hhmmOf(s.startMin)).toBe('14:15');
  });

  it('with no postcode for the new job, the first gap that fits', () => {
    const s = bestSlot(P(0), [S('08:00', '11:00', 5, 'A')], null, 60, minutes)!;
    expect(s).toMatchObject({ extra: null, after: 'A' });
  });
});
