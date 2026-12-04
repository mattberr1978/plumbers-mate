import { describe, it, expect } from 'vitest';
import { dueDate, formatMoney, invoiceTotals, isOverdue, lineTotal, parseMoney } from '@/domain/invoices';

describe('money', () => {
  it('reads pounds typed by hand into pence', () => {
    expect(parseMoney('85')).toBe(8500);
    expect(parseMoney('£85.50')).toBe(8550);
    expect(parseMoney(' 1,250.5 ')).toBe(125050);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('-5')).toBeNull();
  });
  it('shows pence as pounds', () => { expect(formatMoney(8550)).toBe('£85.50'); expect(formatMoney(125000)).toBe('£1,250.00'); });
});

describe('totals', () => {
  const lines = [{ description: 'Boiler service', quantity: 1, unitPence: 8500 }, { description: 'Parts', quantity: 2.5, unitPence: 1000 }];
  it('adds up lines, quantity times price', () => { expect(lineTotal(lines[1])).toBe(2500); expect(invoiceTotals(lines, false)).toEqual({ netPence: 11000, vatPence: 0, totalPence: 11000 }); });
  it('adds 20% VAT only when switched on', () => { expect(invoiceTotals(lines, true)).toEqual({ netPence: 11000, vatPence: 2200, totalPence: 13200 }); });
});

describe('due dates', () => {
  it('is the London date plus the payment terms', () => {
    expect(dueDate(new Date('2026-12-01T10:00:00Z'), 14)).toBe('2026-12-15');
    expect(dueDate(new Date('2026-06-30T23:30:00Z'), 0)).toBe('2026-07-01'); // 00:30 in London
  });
  it('is overdue from the day after it is due', () => {
    expect(isOverdue('2026-12-15', new Date('2026-12-15T22:00:00Z'))).toBe(false);
    expect(isOverdue('2026-12-15', new Date('2026-12-16T09:00:00Z'))).toBe(true);
  });
});

describe('invoice layout rules (I3)', () => {
  it('cleans the invoice number prefix Gary types', async () => {
    const { cleanInvoicePrefix } = await import('@/domain/invoices');
    expect(cleanInvoicePrefix('')).toBe('INV');
    expect(cleanInvoicePrefix(' gg ')).toBe('GG');
    expect(cleanInvoicePrefix('ACME24')).toBe('ACME24');
    expect(cleanInvoicePrefix('G-G')).toBeNull();
    expect(cleanInvoicePrefix('WAYTOOLONGPREFIX')).toBeNull();
  });
  it('shows a job address only when it differs from who pays', async () => {
    const { jobAddressToShow } = await import('@/domain/invoices');
    expect(jobAddressToShow('1 High St, SE12 8AA', '')).toBeNull();
    expect(jobAddressToShow('1 High St, SE12 8AA', null)).toBeNull();
    expect(jobAddressToShow('1 High St, SE12 8AA', '1 high st SE12 8AA')).toBeNull();
    expect(jobAddressToShow('1 High St, SE12 8AA', 'Flat 2, 9 Elm Rd, SE12 9XX')).toBe('Flat 2, 9 Elm Rd, SE12 9XX');
    expect(jobAddressToShow('', 'Flat 2, 9 Elm Rd')).toBe('Flat 2, 9 Elm Rd');
  });
});
