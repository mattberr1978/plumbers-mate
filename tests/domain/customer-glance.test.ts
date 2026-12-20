import { describe, it, expect } from 'vitest';
import { customerGlance, shortMoney } from '@/domain/customer-glance';

const today = '2026-12-01';

describe('UX5: a customer at a glance', () => {
  it('one line: properties, next check due and money owed', () => {
    const g = customerGlance({ kind: 'landlord', properties: 3, dueDates: ['2027-06-01', '2026-12-21', null], owedPence: 12000, today });
    expect(g.line).toBe('3 properties · next check due 21 Dec · £120 owed');
  });

  it('says when a check is overdue', () => {
    const g = customerGlance({ kind: 'landlord', properties: 1, dueDates: ['2026-11-20'], owedPence: 0, today });
    expect(g.line).toBe('1 property · gas check was due 20 Nov');
    expect(g.open).toEqual({ properties: true, invoices: false });
  });

  it('opens what is due or owed, and nothing else', () => {
    expect(customerGlance({ kind: 'landlord', properties: 2, dueDates: ['2026-12-21'], owedPence: 0, today }).open).toEqual({ properties: true, invoices: false });
    expect(customerGlance({ kind: 'landlord', properties: 2, dueDates: ['2027-11-01'], owedPence: 5050, today }).open).toEqual({ properties: false, invoices: true });
    expect(customerGlance({ kind: 'landlord', properties: 2, dueDates: ['2027-11-01'], owedPence: 0, today }).open).toEqual({ properties: false, invoices: false });
  });

  it('a check far off still shows its date but stays folded', () => {
    const g = customerGlance({ kind: 'homeowner', properties: 1, dueDates: ['2027-11-01'], owedPence: 0, today });
    expect(g.line).toBe('1 property · next check due 1 Nov 2027');
    expect(g.open.properties).toBe(false);
  });

  it('a landlord with no property yet has Properties open (the add button is in there)', () => {
    const g = customerGlance({ kind: 'landlord', properties: 0, dueDates: [], owedPence: 0, today });
    expect(g.line).toBe('No properties yet');
    expect(g.open.properties).toBe(true);
  });

  it('a homeowner with nothing yet gets no line', () => {
    expect(customerGlance({ kind: 'homeowner', properties: 0, dueDates: [], owedPence: 0, today }).line).toBe('');
  });

  it('contractors have job addresses', () => {
    expect(customerGlance({ kind: 'contractor', properties: 2, dueDates: [], owedPence: 0, today }).line).toBe('2 job addresses');
    expect(customerGlance({ kind: 'contractor', properties: 1, dueDates: [], owedPence: 0, today }).line).toBe('1 job address');
  });

  it('money in whole pounds unless there are pence', () => {
    expect(shortMoney(12000)).toBe('£120');
    expect(shortMoney(5050)).toBe('£50.50');
    expect(shortMoney(123456)).toBe('£1,234.56');
  });
});
