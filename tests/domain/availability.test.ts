import { describe, it, expect } from 'vitest';
import { callStatus, promise, nextAnswerStart, endOfLondonDay, usualStart, awayLabel, windowFor } from '@/domain/availability';
import { DEFAULT_SETTINGS, type EngineerSettings } from '@/domain/types';

const s = (over: Partial<EngineerSettings> = {}): EngineerSettings => ({ ...DEFAULT_SETTINGS, ...over });
const at = (iso: string) => new Date(iso);
// Wed 2 Dec 2026 is GMT (London = UTC)
describe('promise (what customers are told)', () => {
  it('follows the weekly hours', () => {
    expect(promise(at('2026-12-02T14:59:00Z'), s())).toBe('after 3pm today');
    expect(promise(at('2026-12-02T15:30:00Z'), s())).toBe('later today');
    expect(promise(at('2026-12-02T19:30:00Z'), s())).toBe('tomorrow after 3pm');
    expect(promise(at('2026-12-04T19:30:00Z'), s())).toBe('on Monday after 3pm');
    expect(promise(at('2026-12-05T10:00:00Z'), s())).toBe('on Monday after 3pm');
  });
  it('uses each day’s own start time', () => {
    const hours = [{ days: [1, 3, 4, 5], from: '15:00', to: '19:00' }, { days: [2], from: '16:00', to: '20:00' }];
    expect(promise(at('2026-11-30T20:00:00Z'), s({ answeringHours: hours }))).toBe('tomorrow after 4pm');
  });
  it('names the return date when away', () => {
    expect(promise(at('2026-12-02T10:00:00Z'), s({ away: { until: '2026-12-08' } }))).toBe('on Tuesday 8 December after 3pm (away until then)');
    expect(promise(at('2026-12-02T10:00:00Z'), s({ away: { until: '2026-12-06' } }))).toBe('on Monday 7 December after 3pm (away until then)');
  });
  it('ignores an away date that has passed', () => {
    expect(promise(at('2026-12-09T10:00:00Z'), s({ away: { until: '2026-12-08' } }))).toBe('after 3pm today');
  });
  it('copes with no hours at all', () => {
    const none = s({ answeringHours: [] });
    expect(promise(at('2026-12-02T10:00:00Z'), none)).toBe('as soon as possible');
    expect(callStatus(at('2026-12-02T16:00:00Z'), none).ringThrough).toBe(false);
    expect(nextAnswerStart(at('2026-12-02T16:00:00Z'), none)).toBeNull();
  });
});

describe('callStatus (does a call ring Gary?)', () => {
  const endWed = '2026-12-03T00:00:00.000Z';
  it('rings within hours only', () => {
    expect(callStatus(at('2026-12-02T16:00:00Z'), s())).toMatchObject({ ringThrough: true, reason: 'hours' });
    expect(callStatus(at('2026-12-02T10:00:00Z'), s())).toMatchObject({ ringThrough: false, reason: 'outside' });
  });
  it('honours busy and free overrides until they expire', () => {
    expect(callStatus(at('2026-12-02T16:00:00Z'), s({ override: { mode: 'busy', until: endWed } }))).toMatchObject({ ringThrough: false, reason: 'busy' });
    expect(callStatus(at('2026-12-02T10:00:00Z'), s({ override: { mode: 'free', until: endWed } }))).toMatchObject({ ringThrough: true, reason: 'free' });
    expect(callStatus(at('2026-12-03T16:00:00Z'), s({ override: { mode: 'busy', until: endWed } }))).toMatchObject({ ringThrough: true, reason: 'hours' });
  });
  it('ring-through off and away never ring', () => {
    expect(callStatus(at('2026-12-02T16:00:00Z'), s({ ringThrough: false }))).toMatchObject({ ringThrough: false, reason: 'off' });
    expect(callStatus(at('2026-12-02T16:00:00Z'), s({ away: { until: '2026-12-08' }, override: { mode: 'free', until: endWed } }))).toMatchObject({ ringThrough: false, reason: 'away' });
  });
});

describe('helpers', () => {
  it('endOfLondonDay handles GMT and BST', () => {
    expect(endOfLondonDay(at('2026-03-28T23:50:00Z')).toISOString()).toBe('2026-03-29T00:00:00.000Z');
    expect(endOfLondonDay(at('2026-07-01T22:50:00Z')).toISOString()).toBe('2026-07-01T23:00:00.000Z');
  });
  it('nextAnswerStart skips to the next day with hours, and past an away date', () => {
    expect(nextAnswerStart(at('2026-12-04T16:00:00Z'), s())?.toISOString()).toBe('2026-12-07T15:00:00.000Z');
    expect(nextAnswerStart(at('2026-12-02T10:00:00Z'), s({ away: { until: '2026-12-08' } }))?.toISOString()).toBe('2026-12-08T15:00:00.000Z');
  });
  it('usualStart is the most common start time', () => {
    expect(usualStart(s())).toBe('15:00');
    expect(usualStart(s({ answeringHours: [{ days: [1, 2, 3, 4], from: '15:00', to: '19:00' }, { days: [5], from: '13:00', to: '17:00' }] }))).toBe('15:00');
    expect(usualStart(s({ answeringHours: [] }))).toBeNull();
  });
  it('awayLabel and windowFor', () => {
    expect(awayLabel(s({ away: { until: '2026-12-08' } }))).toBe('Tuesday 8 December');
    expect(awayLabel(s())).toBeNull();
    expect(windowFor(6, s())).toBeNull();
    expect(windowFor(3, s())).toEqual({ from: '15:00', to: '19:00' });
  });
});
