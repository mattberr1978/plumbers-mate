import { describe, it, expect } from 'vitest';
import { lastPrices, lastPriceHint } from '@/domain/invoices';

const inv = (createdAt: string, customerId: string, lines: [string, number][], status = 'sent') => ({
  createdAt: new Date(createdAt), status, content: { customerId, lines: lines.map(([description, unitPence]) => ({ description, quantity: 1, unitPence })) },
});

describe('last prices (I4)', () => {
  const all = [
    inv('2026-11-01T10:00:00Z', 'lena', [['Boiler service', 8000]]),
    inv('2026-11-20T10:00:00Z', 'tom', [['Boiler service', 9500], ['Parts', 0]]),
    inv('2026-11-10T10:00:00Z', 'lena', [['boiler service ', 8500]]),
    inv('2026-12-01T10:00:00Z', 'lena', [['Boiler service', 1]], 'void'),
  ];
  it('takes the newest price for the item, for that customer and for anyone', () => {
    const m = lastPrices(all, 'lena');
    expect(m.get('boiler service')).toEqual({ customerPence: 8500, anyonePence: 9500 });
  });
  it('ignores cancelled invoices and blank prices', () => {
    expect(lastPrices(all, 'lena').get('parts')).toBeUndefined();
  });
  it('a new customer gets only the anyone price', () => {
    expect(lastPrices(all, 'new').get('boiler service')).toEqual({ anyonePence: 9500 });
  });
  it('the hint says whose price it was', () => {
    expect(lastPriceHint({ customerPence: 8500, anyonePence: 9500 }, 'Lena Landlord')).toBe('Last time for Lena: £85.00');
    expect(lastPriceHint({ anyonePence: 9500 }, 'Lena Landlord')).toBe('Last time: £95.00');
    expect(lastPriceHint(undefined, 'Lena')).toBeNull();
  });
});
