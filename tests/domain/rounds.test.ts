import { describe, expect, it } from 'vitest';
import { FEATURES } from '@/domain/features';
import { DEFAULT_ROUNDS } from '@/domain/types';
import { nearbyDays, nextFreeTime, outcodeOf, planVisit, roundsProblems, visitWindow } from '@/domain/rounds';

const r = { perDay: 7, start: '09:00' };
/** What's already in the diary: an SE12 visit on Tue 11 Jan 2028, SE9 on Tue 4 Jan. */
const diary = [{ date: '2028-01-11', outcode: 'SE12' }, { date: '2028-01-04', outcode: 'SE9' }];
const W = [1, 2, 3, 4, 5];
const gsr = { kind: 'gas_safety_record' as const, checkDate: '2027-01-14', dueBy: '2028-01-14', outcode: 'SE12', workdays: W, away: null, taken: [], inDiary: diary };
const full = Array.from({ length: 7 }, (_, i) => ({ date: '2028-01-11', time: `${String(9 + i).padStart(2, '0')}:00`, minutes: 60 }));

it('is a feature, on in the demo and off for real engineers, with a plain description', () => {
  expect(FEATURES.serviceRounds).toMatchObject({ demo: true, live: false });
  expect(FEATURES.serviceRounds.description.length).toBeGreaterThan(40);
  expect(DEFAULT_ROUNDS).toEqual({ perDay: 7, start: '09:00' });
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

describe('planning the visit (days build up on their own)', () => {
  it('lands on a day that already has a visit in the same district, first thing', () => {
    expect(planVisit(r, gsr)).toEqual({ date: '2028-01-11', time: '09:00' });
  });
  it('that day full (7 booked) → the next nearby day, else null (B4’s old rule)', () => {
    expect(planVisit(r, { ...gsr, taken: full, inDiary: [...diary, { date: '2027-12-14', outcode: 'SE12' }] })?.date).toBe('2027-12-14');
    expect(planVisit(r, { ...gsr, taken: full })).toBeNull();
  });
  it('back to back: 3 taken from 9 → 12:00', () => {
    expect(nextFreeTime(r, '2028-01-11', full.slice(0, 3))).toBe('12:00');
  });
  it('fills a gap between visits, and works round a 2-hour job', () => {
    expect(nextFreeTime(r, '2028-01-11', [full[0], full[2]])).toBe('10:00');
    expect(nextFreeTime(r, '2028-01-11', [{ date: '2028-01-11', time: '09:00', minutes: 120 }])).toBe('11:00');
  });
  it('nothing nearby in the window → null (B4’s old rule)', () => {
    expect(planVisit(r, { ...gsr, kind: 'service_record', dueBy: null, outcode: 'SE3' })).toBeNull();
    expect(planVisit(r, { ...gsr, inDiary: [{ date: '2028-03-01', outcode: 'SE12' }] })).toBeNull(); // after it's due
  });
  it('postcode missing → null', () => {
    expect(planVisit(r, { ...gsr, outcode: null })).toBeNull();
  });
  it('nearby days latest first, skipping bank holidays, days away and days he doesn’t work', () => {
    const win = visitWindow('gas_safety_record', '2027-01-14', '2028-01-14');
    const d = [{ date: '2027-12-27', outcode: 'SE12' }, { date: '2027-12-20', outcode: 'SE12' }, { date: '2028-01-11', outcode: 'SE12' }, { date: '2028-01-12', outcode: 'SE9' }];
    expect(nearbyDays('se12', win, d, W, null)).toEqual(['2028-01-11', '2027-12-20']); // 27 Dec 2027 is a bank holiday
    expect(nearbyDays('SE12', win, d, W, '2028-01-01')).toEqual(['2028-01-11']);
    expect(nearbyDays('SE12', win, d, [1, 3, 4, 5], null)).toEqual(['2027-12-20']);
  });
  it('never before `from` (today)', () => {
    expect(planVisit(r, { ...gsr, from: '2028-01-12' })).toBeNull();
  });
  it('a landlord already pencilled on a day inside the window → same day, next free time (before a district day)', () => {
    expect(planVisit(r, { ...gsr, checkDate: '2027-01-20', dueBy: '2028-01-20', outcode: 'SE12', taken: [{ date: '2027-12-21', time: '09:00', minutes: 60 }], sameLandlord: [{ date: '2027-12-21' }] }))
      .toEqual({ date: '2027-12-21', time: '10:00' });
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
  it('rejects bad numbers and start times', () => {
    expect(roundsProblems(r, W)).toEqual([]);
    expect(roundsProblems({ ...r, perDay: 0 }, W)).toHaveLength(1);
    expect(roundsProblems({ ...r, start: '13:00' }, W)).toHaveLength(1);
  });
});
