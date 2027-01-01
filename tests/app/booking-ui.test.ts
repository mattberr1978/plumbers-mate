import { describe, expect, it } from 'vitest';
import { bookedLine, bookingDefault, dayStart, dayTiles, fitWords, usualKind, visitTicks, wantsText, TEXT_ASKED, VISIT_ASKED } from '@/app/(engineer)/inbox/[id]/book/booking-ui';

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

describe('AP7 booking screens: shared rules', () => {
  it('Text them the booking: on unless switched off; old forms without the switch still text', () => {
    expect(wantsText(form({}))).toBe(true);
    expect(wantsText(form({ [TEXT_ASKED]: '1', textThem: 'yes' }))).toBe(true);
    expect(wantsText(form({ [TEXT_ASKED]: '1' }))).toBe(false);
  });

  it('the engineer’s start time, snapped to the list, 9am when not set', () => {
    expect(dayStart({})).toBe('09:00');
    expect(dayStart({ rounds: { start: '08:30' } })).toBe('08:30');
    expect(dayStart({ rounds: { start: '08:40' } })).toBe('08:45');
    expect(dayStart({ rounds: { start: 'soon' } })).toBe('09:00');
  });

  it('the usual job: landlords and agents a gas check, everyone else a service, nobody new a guess', () => {
    expect(usualKind('landlord')).toBe('landlord');
    expect(usualKind('agent')).toBe('landlord');
    expect(usualKind('homeowner')).toBe('service');
    expect(usualKind(null)).toBeNull();
  });

  it('day tiles: Today first, a job count for the dot, weekends marked, words for a screen reader', () => {
    const t = dayTiles([{ value: '2026-12-22', label: 'Tue 22 Dec' }, { value: '2026-12-23', label: 'Wed 23 Dec' }, { value: '2026-12-26', label: 'Sat 26 Dec' }], { '2026-12-23': [1, 2] });
    expect(t[0]).toMatchObject({ top: 'Today', num: '22', mon: 'Dec', jobs: 0, spoken: 'Today, Tue 22 Dec – free' });
    expect(t[1]).toMatchObject({ top: 'Wed', mon: null, jobs: 2, spoken: 'Tomorrow, Wed 23 Dec – 2 jobs already' });
    expect(t[2].weekend).toBe(true);
  });

  describe('what Book it opens with', () => {
    const base = { picked: null, pickedTime: null, current: null, best: {}, top: null, usual: null, start: '09:00' } as const;
    const busy = { date: '2026-12-23', time: '11:15', jobsThatDay: 2 };
    const free = { date: '2026-12-24', time: '09:00', jobsThatDay: 0 };

    it('nothing known: no day, the engineer’s start time', () => {
      expect(bookingDefault(base)).toEqual({ date: null, slot: 'exact', time: '09:00', least: false });
    });
    it('the best fit is picked; on a day with work it says least driving', () => {
      expect(bookingDefault({ ...base, top: busy, best: { [busy.date]: busy } })).toEqual({ date: busy.date, slot: 'exact', time: '11:15', least: true });
      expect(bookingDefault({ ...base, top: free, best: { [free.date]: free } })).toEqual({ date: free.date, slot: 'exact', time: '09:00', least: false });
    });
    it('a day picked elsewhere stays; its least-driving time is used when it has work', () => {
      expect(bookingDefault({ ...base, picked: busy.date, top: free, best: { [busy.date]: busy } })).toMatchObject({ date: busy.date, time: '11:15', least: true });
      expect(bookingDefault({ ...base, picked: '2026-12-30', top: free })).toEqual({ date: '2026-12-30', slot: 'exact', time: '09:00', least: false });
    });
    it('a tapped suggestion keeps its time', () => {
      expect(bookingDefault({ ...base, picked: busy.date, pickedTime: '11:15', best: { [busy.date]: busy } })).toEqual({ date: busy.date, slot: 'exact', time: '11:15', least: true });
    });
    it('an install keeps All day; changing a booking keeps it as it was', () => {
      expect(bookingDefault({ ...base, usual: 'allday', top: busy, best: { [busy.date]: busy } })).toMatchObject({ slot: 'allday', least: false });
      expect(bookingDefault({ ...base, top: busy, current: { bookedDate: '2026-12-29', slot: 'morning', exactTime: null } })).toEqual({ date: '2026-12-29', slot: 'morning', time: '09:00', least: false });
    });
  });

  it('where a time fits, in words', () => {
    expect(fitWords({ extra: 6, after: 'Ola Bankole', before: 'Martin Gee', jobsThatDay: 2 })).toBe('Between Ola Bankole and Martin Gee · about +6 min extra driving');
    expect(fitWords({ extra: 1, after: 'Ola Bankole', before: null, jobsThatDay: 1 })).toBe('After Ola Bankole · on your way – hardly any extra driving');
    expect(fitWords({ extra: null, after: null, before: null, jobsThatDay: 0 })).toBe('Nothing else booked that day');
  });

  it('the smile after booking', () => {
    expect(bookedLine('Tue 22 Dec, 9am')).toBe('Booked for Tue 22 Dec, 9am ✓');
  });
});

describe('C7 – the properties ticked on Book it', () => {
  it('reads the ticks only when the list was on the form; none ticked clears them', () => {
    const f = (pairs: [string, string][]) => { const d = new FormData(); for (const [k, v] of pairs) d.append(k, v); return d; };
    expect(visitTicks(f([]))).toBeUndefined();
    expect(visitTicks(f([[VISIT_ASKED, '1']]))).toEqual([]);
    expect(visitTicks(f([[VISIT_ASKED, '1'], ['visitProperty', 'a'], ['visitProperty', 'b']]))).toEqual(['a', 'b']);
  });
});
