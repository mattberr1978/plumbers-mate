import { describe, it, expect } from 'vitest';
import { MAX_VISIT_PROPERTIES, perPropertyMinutes, propertiesWord, slotTooShort, visitLength, visitList, visitMinutes } from '@/domain/visit';

describe('C7 – several properties, one visit', () => {
  it('a visit holds 1 to 10 properties', () => {
    expect(MAX_VISIT_PROPERTIES).toBe(10);
  });

  it('certificates take 45 minutes a property (Assumed); other jobs their usual length', () => {
    expect(perPropertyMinutes('service_cert')).toBe(45);
    expect(perPropertyMinutes('no_heat')).toBe(60);
    expect(perPropertyMinutes(null)).toBe(60);
  });

  it('total length is the per-property length × the count; one property keeps the usual length', () => {
    expect(visitMinutes('service_cert', 4)).toBe(180);
    expect(visitMinutes('service_cert', 2)).toBe(90);
    expect(visitMinutes('service_cert', 1)).toBeNull();
    expect(visitMinutes('service_cert', 0)).toBeNull();
  });

  it('says "4 properties" only when there is more than one', () => {
    expect(propertiesWord(4)).toBe('4 properties');
    expect(propertiesWord(2)).toBe('2 properties');
    expect(propertiesWord(1)).toBeNull();
  });

  it('lists every address with its postcode for the text', () => {
    expect(visitList([{ address: 'Flat 1, 4 Elm Road', postcode: 'SE12 8AA' }, { address: 'Flat 2, 4 Elm Road', postcode: null }]))
      .toBe('Flat 1, 4 Elm Road, SE12 8AA; Flat 2, 4 Elm Road');
  });

  it('says how long a visit takes in plain words', () => {
    expect(visitLength(45)).toBe('about 45 min');
    expect(visitLength(60)).toBe('about 1 hour');
    expect(visitLength(90)).toBe('about 1½ hours');
    expect(visitLength(135)).toBe('about 2¼ hours');
    expect(visitLength(180)).toBe('about 3 hours');
    expect(visitLength(450)).toBe('about 7½ hours');
    expect(visitLength(525)).toBe('about 8¾ hours');
  });

  it('a slot that is too short for the visit says so; a start time never is', () => {
    expect(slotTooShort('morning', 450)).toBe('That’s about 7½ hours – pick All day or a start time');
    expect(slotTooShort('evening', 225)).toBe('That’s about 3¾ hours – pick All day or a start time');
    expect(slotTooShort('allday', 600)).toBe('That’s about 10 hours – more than a day. Pick a start time or take a property off');
    expect(slotTooShort('morning', 240)).toBeNull();
    expect(slotTooShort('allday', 450)).toBeNull();
    expect(slotTooShort('exact', 600)).toBeNull();
    expect(slotTooShort('morning', null)).toBeNull();
  });
});
