import { describe, expect, it } from 'vitest';
import { highlightParts, isShortSearch, phoneDigits, searchWords } from '@/domain/customer-search';

describe('customer search helpers', () => {
  it('reads phone numbers in any form', () => {
    for (const q of ['07700 900123', '+447700900123', '447700900123', '0044 7700 900123']) expect(phoneDigits(q)).toBe('7700900123');
    expect(phoneDigits('900123')).toBe('900123');
    expect(phoneDigits('SE12 9XX')).toBeNull();
    expect(phoneDigits('12')).toBeNull();
  });
  it('splits words and spots short searches', () => {
    expect(searchWords('  High St,  Lee ')).toEqual(['high', 'st', 'lee']);
    expect(isShortSearch('le')).toBe(true);
    expect(isShortSearch(' l e ')).toBe(true);
    expect(isShortSearch('lee')).toBe(false);
  });
  it('marks matching text', () => {
    expect(highlightParts('Lena Landlord', 'lan')).toEqual([{ text: 'Lena ', hit: false }, { text: 'Lan', hit: true }, { text: 'dlord', hit: false }]);
    expect(highlightParts('Bob', '')).toEqual([{ text: 'Bob', hit: false }]);
  });
});
