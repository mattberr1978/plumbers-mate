import { describe, it, expect } from 'vitest';
import { landingPropertyId, letterBar, letterOf, nextBooked } from '@/domain/customer-hub';

describe('AP4 customer hub rules', () => {
  it('sorts names under a letter, odd ones under #', () => {
    expect(letterOf('  dele Okafor')).toBe('D');
    expect(letterOf('7 Pipe Ltd')).toBe('#');
  });
  it('the letter bar marks which letters have someone, and hides # unless needed', () => {
    const bar = letterBar(['Anna', 'Bob']);
    expect(bar).toHaveLength(26);
    expect(bar.filter((b) => b.present).map((b) => b.letter)).toEqual(['A', 'B']);
    expect(letterBar(['1st Lets']).at(-1)).toEqual({ letter: '#', present: true });
  });
  it('a landlord with one property opens on it; nobody else does', () => {
    expect(landingPropertyId('landlord', ['p1'])).toBe('p1');
    expect(landingPropertyId('landlord', ['p1', 'p2'])).toBeNull();
    expect(landingPropertyId('landlord', [])).toBeNull();
    expect(landingPropertyId('homeowner', ['p1'])).toBeNull();
    expect(landingPropertyId('agent', ['p1'])).toBeNull();
  });
  it('next job is the soonest booked one from today on', () => {
    const jobs = [
      { id: 'a', status: 'booked', bookedDate: '2026-12-01' },
      { id: 'b', status: 'booked', bookedDate: '2026-12-30' },
      { id: 'c', status: 'booked', bookedDate: '2026-12-24' },
      { id: 'd', status: 'open', bookedDate: '2026-12-23' },
    ];
    expect(nextBooked(jobs, '2026-12-22')?.id).toBe('c');
    expect(nextBooked(jobs, '2027-01-01')).toBeNull();
  });
});
