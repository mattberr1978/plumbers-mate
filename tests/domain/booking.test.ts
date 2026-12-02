import { describe, it, expect } from 'vitest';
import { slotWord, defaultSlot, installLengthNote, bookingDays, bookingWindow, bookingWhen, defaultMinutes, exactTimeOptions } from '@/domain/booking';

const NOW = new Date('2026-12-02T10:00:00Z'); // Wed 2 Dec

describe('bookingDays', () => {
  it('offers the next 14 days starting today, UK style', () => {
    const d = bookingDays(NOW);
    expect(d).toHaveLength(14);
    expect(d[0]).toEqual({ value: '2026-12-02', label: 'Wed 2 Dec' });
    expect(d[13].value).toBe('2026-12-15');
  });
  it('uses the London date just after midnight in summer', () => {
    expect(bookingDays(new Date('2026-06-30T23:30:00Z'))[0].value).toBe('2026-07-01');
  });
});

describe('bookingWindow', () => {
  it('maps the three slots to their hours', () => {
    expect(bookingWindow('2026-12-03', 'morning', 'service_cert')).toMatchObject({ start: new Date('2026-12-03T08:00:00Z'), end: new Date('2026-12-03T12:00:00Z') });
    expect(bookingWindow('2026-12-03', 'afternoon', null).end).toEqual(new Date('2026-12-03T17:00:00Z'));
    expect(bookingWindow('2026-12-03', 'evening', null).start).toEqual(new Date('2026-12-03T17:00:00Z'));
  });
  it('gives exact times a default length by job type', () => {
    const hour = (j: Parameters<typeof bookingWindow>[2]) => { const w = bookingWindow('2026-12-03', 'exact', j, '09:15'); return (w.end.getTime() - w.start.getTime()) / 60000; };
    expect(hour('service_cert')).toBe(60);
    expect(hour('no_heat')).toBe(60);
    expect(hour('plumbing')).toBe(60);
    expect(hour('install')).toBe(300);
    expect(hour('other')).toBe(60);
    expect(bookingWindow('2026-12-03', 'exact', 'plumbing', '09:15').start).toEqual(new Date('2026-12-03T09:15:00Z'));
    expect(defaultMinutes(null)).toBe(60);
  });
  it('is right across the clocks going forward (29 Mar 2026) and back (25 Oct 2026)', () => {
    expect(bookingWindow('2026-03-28', 'morning', null).start).toEqual(new Date('2026-03-28T08:00:00Z'));
    expect(bookingWindow('2026-03-29', 'morning', null).start).toEqual(new Date('2026-03-29T07:00:00Z'));
    expect(bookingWindow('2026-10-25', 'morning', null).start).toEqual(new Date('2026-10-25T08:00:00Z'));
    expect(bookingWindow('2026-10-24', 'afternoon', null).end).toEqual(new Date('2026-10-24T16:00:00Z'));
  });
  it('rejects bad input', () => {
    expect(() => bookingWindow('2026-13-40', 'morning', null)).toThrow();
    expect(() => bookingWindow('2026-12-03', 'night' as never, null)).toThrow();
    expect(() => bookingWindow('2026-12-03', 'exact', null, '09:10')).toThrow(/15/);
    expect(() => bookingWindow('2026-12-03', 'exact', null)).toThrow();
  });
});

describe('all-day slot', () => {
  it('runs 8am to 5pm London time', () => {
    const w = bookingWindow('2026-12-03', 'allday', 'install');
    expect(w.start).toEqual(new Date('2026-12-03T08:00:00Z'));
    expect(w.end).toEqual(new Date('2026-12-03T17:00:00Z'));
  });
  it('is worded "all day"', () => {
    expect(slotWord('allday')).toBe('all day');
    expect(bookingWhen('2026-12-03', 'allday', null)).toBe('Thu 3 Dec, all day');
  });
  it('is pre-selected for installs only', () => {
    expect(defaultSlot('install')).toBe('allday');
    expect(defaultSlot('service_cert')).toBeNull();
    expect(defaultSlot(null)).toBeNull();
  });
  it('says installs take about 4–6 hours', () => {
    expect(installLengthNote('install')).toBe('about 4–6 hours');
    expect(installLengthNote('no_heat')).toBeNull();
  });
});

describe('bookingWhen', () => {
  it('writes the day and slot in plain words', () => {
    expect(bookingWhen('2026-12-03', 'morning', null)).toBe('Thu 3 Dec, morning');
    expect(bookingWhen('2026-12-03', 'exact', '14:15')).toBe('Thu 3 Dec, 2:15pm');
  });
});

it('offers exact times in 15-minute steps', () => {
  const t = exactTimeOptions();
  expect(t[0]).toBe('07:00');
  expect(t).toContain('13:45');
  expect(t.every((x) => Number(x.slice(3)) % 15 === 0)).toBe(true);
});
