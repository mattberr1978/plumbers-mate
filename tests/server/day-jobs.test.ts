import { describe, expect, it } from 'vitest';
import { minutesOf } from '@/server/day-jobs';
import { contractOf } from '@/server/certificates';

describe('one day: ordering own and contract jobs together', () => {
  it('reads the diary times', () => {
    expect(minutesOf('9am')).toBe(540);
    expect(minutesOf('11:15am')).toBe(675);
    expect(minutesOf('12:15pm')).toBe(735);
    expect(minutesOf('3pm')).toBe(900);
    expect(minutesOf('12am')).toBe(0);
    expect(minutesOf('Morning')).toBe(540);
    expect(minutesOf('Afternoon')).toBe(780);
    expect(minutesOf('All day')).toBe(480);
    expect(minutesOf(null)).toBe(720);
    expect(minutesOf('whenever')).toBe(720);
  });
});

describe('contract records are marked', () => {
  it('knows a record started from a contractor’s job', () => {
    expect(contractOf({ content: { contract: { name: 'Meridian', ref: 'MR1', stopId: 's1' } } })).toEqual({ name: 'Meridian', ref: 'MR1', stopId: 's1' });
    expect(contractOf({ content: { record: {} } })).toBeNull();
    expect(contractOf({ content: { contract: { name: 3 } } })).toBeNull();
  });
});
