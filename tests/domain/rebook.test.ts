import { describe, expect, it } from 'vitest';
import { BANK_HOLIDAYS, confirmMonth, isChange, isWorkingDay, pencilDate, pencilTime, pickFreeDay, pencilledLong, pencilledShort } from '@/domain/rebook';

describe('next visit date (51 weeks on, a working day)', () => {
  it('is 51 weeks after the visit, the same weekday', () => {
    expect(pencilDate('2026-11-10', null)).toBe('2027-11-02'); // Tue → Tue, a week before the anniversary
  });

  it('moves a bank holiday to the working day before', () => {
    // Visit Mon 1 Jun 2026 → 51 weeks on is Mon 24 May 2027, an ordinary working day.
    expect(pencilDate('2026-06-01', null)).toBe('2027-05-24');
    // Visit Mon 7 Sep 2026 → Mon 30 Aug 2027 is the summer bank holiday → Fri 27 Aug.
    expect(pencilDate('2026-09-07', null)).toBe('2027-08-27');
    // Visit Mon 4 Jan 2027 → Mon 27 Dec 2027 and Tue 28 Dec are bank holidays → Fri 24 Dec.
    expect(pencilDate('2027-01-04', null)).toBe('2027-12-24');
  });

  it('moves a weekend to the Friday before', () => {
    // A Saturday visit lands on a Saturday 51 weeks later.
    expect(pencilDate('2026-12-05', null)).toBe('2027-11-26');
    expect(pencilDate('2026-12-06', null)).toBe('2027-11-26');
  });

  it('never lands after the due date (landlord records)', () => {
    expect(pencilDate('2026-11-10', '2027-10-30')).toBe('2027-10-29'); // due Sat 30 Oct → Fri 29 Oct
    expect(pencilDate('2026-11-10', '2027-11-10')).toBe('2027-11-02');
  });

  it('knows the England & Wales bank holidays 2026–2028', () => {
    expect(BANK_HOLIDAYS).toContain('2026-12-28');
    expect(BANK_HOLIDAYS).toContain('2027-03-26');
    expect(BANK_HOLIDAYS).toContain('2028-01-03');
    expect(isWorkingDay('2027-12-27')).toBe(false);
    expect(isWorkingDay('2027-12-29')).toBe(true);
    expect(isWorkingDay('2027-11-27')).toBe(false);
  });
});

describe('clashes', () => {
  it('keeps the day when it is free', () => {
    expect(pickFreeDay('2027-11-04', () => true)).toBe('2027-11-04');
  });
  it('uses the nearest free day earlier that week', () => {
    const busy = new Set(['2027-11-04', '2027-11-03']);
    expect(pickFreeDay('2027-11-04', (d) => !busy.has(d))).toBe('2027-11-02');
  });
  it('skips bank holidays when going earlier', () => {
    // Wed 29 Dec 2027 is busy; Mon 27 / Tue 28 are bank holidays → nothing free that week, keep the day.
    expect(pickFreeDay('2027-12-29', (d) => d !== '2027-12-29')).toBe('2027-12-29');
  });
  it('keeps the day if the whole week before it is full', () => {
    expect(pickFreeDay('2027-11-03', () => false)).toBe('2027-11-03');
  });
});

describe('time and words', () => {
  it('uses the London time of the visit, to the quarter hour, within booking hours', () => {
    expect(pencilTime(new Date('2026-11-10T15:07:00Z'))).toBe('15:00');
    expect(pencilTime(new Date('2026-07-10T14:20:00Z'))).toBe('15:15'); // BST
    expect(pencilTime(new Date('2026-11-10T05:00:00Z'))).toBe('07:00');
    expect(pencilTime(new Date('2026-11-10T22:00:00Z'))).toBe('20:00');
  });
  it('says when, the way Gary reads it', () => {
    expect(pencilledShort('2027-11-09', '15:00')).toBe('Tue 9 Nov at 3pm');
    expect(pencilledLong('2027-11-09', '15:00')).toBe('Tue 9 Nov 2027, 3pm');
  });
  it('says which month the confirm text goes out', () => {
    expect(confirmMonth('2027-11-09', '2027-11-16')).toBe('Oct'); // 30 days before the due date
    expect(confirmMonth('2027-11-09', null)).toBe('Oct'); // 30 days before the visit
  });
  it('spots CHANGE', () => {
    expect(['CHANGE', 'change.', 'Change please', ' change! '].every(isChange)).toBe(true);
    expect(['changed my mind', 'no', 'exchange'].some(isChange)).toBe(false);
  });
});
