import { describe, expect, it } from 'vitest';
import { rangeFor, parseRange, matchesSearch, inRange } from '@/domain/date-range';

// Wed 10 Dec 2026, 12:00 UTC (GMT)
const wed = new Date('2026-12-10T12:00:00Z');

describe('rangeFor', () => {
  it('today and tomorrow', () => {
    expect(rangeFor('today', wed)).toEqual({ from: '2026-12-10', to: '2026-12-10' });
    expect(rangeFor('tomorrow', wed)).toEqual({ from: '2026-12-11', to: '2026-12-11' });
  });
  it('weeks start on Monday', () => {
    expect(rangeFor('week', wed)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(rangeFor('nextweek', wed)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(rangeFor('lastweek', wed)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
  });
  it('a Sunday belongs to the week that started the Monday before', () => {
    expect(rangeFor('week', new Date('2026-12-13T12:00:00Z'))).toEqual({ from: '2026-12-07', to: '2026-12-13' });
  });
  it('this month', () => {
    expect(rangeFor('month', wed)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(rangeFor('month', new Date('2026-02-10T12:00:00Z'))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
  it('uses London time: 23:30 UTC in summer is already tomorrow', () => {
    expect(rangeFor('today', new Date('2026-07-01T23:30:00Z'))).toEqual({ from: '2026-07-02', to: '2026-07-02' });
  });
});

describe('parseRange', () => {
  it('chip wins, then custom dates, otherwise nothing', () => {
    expect(parseRange({ range: 'week' }, wed)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(parseRange({ from: '2026-12-01', to: '2026-12-05' }, wed)).toEqual({ from: '2026-12-01', to: '2026-12-05' });
    expect(parseRange({ from: '2026-12-01' }, wed)).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    expect(parseRange({ from: '2026-12-05', to: '2026-12-01' }, wed)).toEqual({ from: '2026-12-01', to: '2026-12-05' });
    expect(parseRange({ from: 'nonsense' }, wed)).toBeNull();
    expect(parseRange({}, wed)).toBeNull();
  });
});

describe('inRange', () => {
  it('is inclusive and London-based', () => {
    const r = { from: '2026-12-07', to: '2026-12-13' };
    expect(inRange('2026-12-07', r)).toBe(true);
    expect(inRange('2026-12-13', r)).toBe(true);
    expect(inRange('2026-12-14', r)).toBe(false);
    expect(inRange(new Date('2026-07-01T23:30:00Z'), { from: '2026-07-02', to: '2026-07-02' })).toBe(true);
  });
});

describe('matchesSearch', () => {
  it('matches any word-part across fields, ignoring case', () => {
    expect(matchesSearch(['Dave Hart', '12 High St', 'GSR-0004'], 'hart')).toBe(true);
    expect(matchesSearch(['Dave Hart', '12 High St', 'GSR-0004'], 'high st')).toBe(true);
    expect(matchesSearch(['Dave Hart', '12 High St', 'GSR-0004'], 'gsr-0004')).toBe(true);
    expect(matchesSearch(['Dave Hart'], 'smith')).toBe(false);
    expect(matchesSearch(['Dave Hart'], '  ')).toBe(true);
  });
});
