import { describe, it, expect } from 'vitest';
import { parseHours, parseNewEngineer, slugFor } from '@/domain/new-engineer';

const good = {
  businessName: 'Dave Heating',
  ownerFirstName: 'Dave',
  mobile: '07700 900 321',
  businessNumber: '020 7946 0999',
  basePostcode: 'se12 8aa',
  gasSafeNumber: '123456',
  hours: 'Mon-Fri 15:00-19:00',
};

describe('working hours typed by Matt', () => {
  it('reads a day range and a time range', () => {
    expect(parseHours('Mon-Fri 15:00-19:00')).toEqual([{ days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' }]);
  });

  it('reads several windows, single days and lists', () => {
    expect(parseHours('Mon-Fri 15:00-19:00, Sat 9:00-12:30')).toEqual([
      { days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' },
      { days: [6], from: '09:00', to: '12:30' },
    ]);
    expect(parseHours('mon,wed,fri 08:00-17:00')).toEqual([{ days: [1, 3, 5], from: '08:00', to: '17:00' }]);
    expect(parseHours('Sat-Sun 10:00-14:00')).toEqual([{ days: [6, 0], from: '10:00', to: '14:00' }]);
  });

  it('turns down hours it cannot understand', () => {
    expect(parseHours('whenever')).toBeNull();
    expect(parseHours('Mon-Fri 19:00-15:00')).toBeNull();
    expect(parseHours('Mon-Fri 25:00-26:00')).toBeNull();
    expect(parseHours('')).toBeNull();
  });
});

describe('a new engineer for the live copy', () => {
  it('tidies phone numbers, postcode and hours', () => {
    const r = parseNewEngineer(good);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      businessName: 'Dave Heating',
      ownerFirstName: 'Dave',
      mobileNumber: '+447700900321',
      businessNumber: '+442079460999',
      basePostcode: 'SE12 8AA',
      gasSafeNumber: '123456',
    });
    expect(r.value.answeringHours).toEqual([{ days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' }]);
  });

  it('uses the usual hours when none are given', () => {
    const r = parseNewEngineer({ ...good, hours: '' });
    expect(r.ok && r.value.answeringHours).toEqual([{ days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' }]);
  });

  it('says what is wrong in plain words', () => {
    const r = parseNewEngineer({ businessName: ' ', ownerFirstName: '', mobile: '020 7946 0000', businessNumber: 'abc', basePostcode: 'SE12', gasSafeNumber: '12', hours: 'sometimes' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(['basePostcode', 'businessName', 'businessNumber', 'gasSafeNumber', 'hours', 'mobile', 'ownerFirstName']);
    expect(r.errors.mobile).toMatch(/mobile/i);
  });
});

describe('web address for the engineer', () => {
  it('is made from the business name', () => {
    expect(slugFor('Dave’s Heating & Gas Ltd.')).toBe('daves-heating-gas-ltd');
    expect(slugFor('  ')).toBe('engineer');
  });
});
