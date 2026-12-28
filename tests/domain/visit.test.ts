import { describe, it, expect } from 'vitest';
import { MAX_VISIT_PROPERTIES, perPropertyMinutes, propertiesWord, visitList, visitMinutes } from '@/domain/visit';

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
});
