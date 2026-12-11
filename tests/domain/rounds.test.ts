import { describe, expect, it } from 'vitest';
import { FEATURES } from '@/domain/features';
import { DEFAULT_ROUNDS } from '@/domain/types';
import { nextFreeTime, outcodeOf, planVisit, roundDays, roundsProblems, visitWindow } from '@/domain/rounds';

const r = { areas: [{ outcode: 'SE12', days: [2] }], perDay: 7, start: '09:00' };
const W = [1, 2, 3, 4, 5];
const gsr = { kind: 'gas_safety_record' as const, checkDate: '2027-01-14', dueBy: '2028-01-14', outcode: 'SE12', workdays: W, away: null, taken: [] };
const full = Array.from({ length: 7 }, (_, i) => ({ date: '2028-01-11', time: `${String(9 + i).padStart(2, '0')}:00`, minutes: 60 }));

it('is a feature, on in the demo and off for real engineers, with a plain description', () => {
  expect(FEATURES.serviceRounds).toMatchObject({ demo: true, live: false });
  expect(FEATURES.serviceRounds.description.length).toBeGreaterThan(40);
  expect(DEFAULT_ROUNDS).toEqual({ areas: [], perDay: 7, start: '09:00' });
});

describe('the window the next visit must fall in', () => {
  it('gas safety record: up to 2 months before it is due, never after', () => {
    expect(visitWindow('gas_safety_record', '2027-01-14', '2028-01-14')).toEqual({ earliest: '2027-11-14', latest: '2028-01-14' });
  });
  it('boiler service: 51 weeks on, 4 weeks either side', () => {
    expect(visitWindow('service_record', '2027-01-14', null)).toEqual({ earliest: '2027-12-09', latest: '2028-02-03' });
  });
  it('boiler service: never after the date Gary chose', () => {
    expect(visitWindow('service_record', '2027-01-14', '2028-01-01').latest).toBe('2028-01-01');
  });
  it('keeps month ends inside the month', () => {
    expect(visitWindow('gas_safety_record', '2027-04-30', '2028-04-30').earliest).toBe('2028-02-29');
  });
});

describe('planning the visit', () => {
  it('lands on the latest round day before it is due, first thing', () => {
    expect(planVisit(r, gsr)).toEqual({ date: '2028-01-11', time: '09:00' });
  });
  it('a full round day (7 booked) → the round day before', () => {
    expect(planVisit(r, { ...gsr, taken: full })?.date).toBe('2028-01-04');
  });
  it('back to back: 3 taken from 9 → 12:00', () => {
    expect(nextFreeTime(r, '2028-01-11', full.slice(0, 3))).toBe('12:00');
  });
  it('fills a gap between visits, and works round a 2-hour job', () => {
    expect(nextFreeTime(r, '2028-01-11', [full[0], full[2]])).toBe('10:00');
    expect(nextFreeTime(r, '2028-01-11', [{ date: '2028-01-11', time: '09:00', minutes: 120 }])).toBe('11:00');
  });
  it('area with no round → null (B4’s old rule)', () => {
    expect(planVisit(r, { ...gsr, kind: 'service_record', dueBy: null, outcode: 'SE9' })).toBeNull();
  });
  it('postcode missing → null', () => {
    expect(planVisit(r, { ...gsr, outcode: null })).toBeNull();
  });
  it('every round day full → null, never dropped', () => {
    const allFull = roundDays(r, 'SE12', visitWindow('gas_safety_record', '2027-01-14', '2028-01-14'), W, null)
      .flatMap((date) => full.map((t) => ({ ...t, date })));
    expect(planVisit(r, { ...gsr, taken: allFull })).toBeNull();
  });
  it('an area with two round days → the latest of either', () => {
    const two = { ...r, areas: [{ outcode: 'SE12', days: [2, 4] }] };
    expect(planVisit(two, { ...gsr, checkDate: '2027-01-15', dueBy: '2028-01-15' })?.date).toBe('2028-01-13'); // Thu
  });
  it('skips bank holidays, days away and days he doesn’t work', () => {
    const mon = { ...r, areas: [{ outcode: 'SE12', days: [1] }] };
    expect(planVisit(mon, { ...gsr, checkDate: '2027-01-04', dueBy: '2028-01-04' })?.date).toBe('2027-12-20'); // 3 Jan 2028 and 27 Dec 2027 are bank holidays
    expect(planVisit(r, { ...gsr, away: '2028-01-12' })).toBeNull(); // away until after every Tuesday in the window
    expect(planVisit(r, { ...gsr, workdays: [1, 3, 4, 5] })).toBeNull();
  });
  it('never before `from` (today)', () => {
    expect(planVisit(r, { ...gsr, from: '2028-01-12' })).toBeNull();
  });
  it('a landlord already pencilled on a day inside the window → same day, next free time', () => {
    expect(planVisit(r, { ...gsr, checkDate: '2027-01-20', dueBy: '2028-01-20', outcode: 'SE9', taken: [{ date: '2028-01-04', time: '09:00', minutes: 60 }], sameLandlord: [{ date: '2028-01-04' }] }))
      .toEqual({ date: '2028-01-04', time: '10:00' });
  });
  it('a landlord day outside the window is ignored', () => {
    expect(planVisit(r, { ...gsr, sameLandlord: [{ date: '2028-03-01' }] })).toEqual({ date: '2028-01-11', time: '09:00' });
  });
});

describe('outcodes', () => {
  it('takes the last full postcode in the address', () => {
    expect(outcodeOf('4 Elm Road, Lee, SE12 9XX')).toBe('SE12');
    expect(outcodeOf('Flat 2, 1 se9 4ab')).toBe('SE9');
    expect(outcodeOf('Flat 2, no postcode')).toBeNull();
    expect(outcodeOf('SE12')).toBeNull();
  });
});

describe('checking the settings', () => {
  it('rejects bad outcodes, days and numbers', () => {
    expect(roundsProblems(r, W)).toEqual([]);
    expect(roundsProblems({ ...r, perDay: 0 }, W)).toHaveLength(1);
    expect(roundsProblems({ ...r, areas: [{ outcode: 'SE12 9XX', days: [2] }] }, W)).toHaveLength(1);
    expect(roundsProblems({ ...r, areas: [{ outcode: 'SE12', days: [6] }] }, W)).toHaveLength(1);
    expect(roundsProblems({ ...r, areas: [{ outcode: 'SE12', days: [6] }] }, [1, 2, 3, 4, 5, 6])).toEqual([]);
    expect(roundsProblems({ ...r, start: '13:00' }, W)).toHaveLength(1);
  });
});
