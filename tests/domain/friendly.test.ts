import { describe, expect, it } from 'vitest';
import { friendlyDay, friendlyWhen, paidWin } from '@/domain/friendly';

const now = new Date('2026-12-08T10:00:00Z'); // Tue 8 Dec

describe('friendly times', () => {
  it('says today / tomorrow / yesterday', () => {
    expect(friendlyDay('2026-12-08', now)).toBe('today');
    expect(friendlyDay('2026-12-09', now)).toBe('tomorrow');
    expect(friendlyDay('2026-12-07', now)).toBe('yesterday');
  });
  it('uses weekday and date otherwise, never ISO', () => {
    expect(friendlyDay('2026-12-16', now)).toBe('Wed 16 Dec');
    expect(friendlyDay('2027-01-05', now)).toBe('Tue 5 Jan 2027');
  });
  it('adds the time in London', () => {
    expect(friendlyWhen(new Date('2026-12-08T15:00:00Z'), now)).toBe('today 3pm');
    expect(friendlyWhen(new Date('2026-12-09T09:30:00Z'), now)).toBe('tomorrow 9:30am');
  });
  it('shows a win with the real numbers', () => {
    expect(paidWin(8500, 34000)).toBe('Nice one – £85.00 in. £340.00 still owed.');
    expect(paidWin(8500, 0)).toBe('Nice one – £85.00 in. Nothing else owed.');
  });
});
