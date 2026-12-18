import { formatMoney } from '@/domain/invoices';
import { describe, it, expect } from 'vitest';
import { accountantMessage, periodMonths, exportPeriods, parsePeriod, taxYearOf, toCsv, summarise, monthlyTotals, type ExportRow } from '@/domain/accountant';

const row = (o: Partial<ExportRow> = {}): ExportRow => ({
  number: 'INV-0001', date: '2026-11-03', customer: 'Lena Landlord', jobAddress: '4 Elm Road, SE12 8AA',
  totalPence: 8500, paidDate: null, status: 'Unpaid', ...o,
});

describe('tax year (6 Apr to 5 Apr)', () => {
  it('18 Dec 2026 is in the 2026–27 tax year', () => {
    expect(taxYearOf('2026-12-18')).toEqual({ key: 'tax-2026', from: '2026-04-06', to: '2027-04-05', label: 'Tax year 2026–27' });
  });
  it('5 Apr 2026 is still in 2025–26; 6 Apr starts 2026–27', () => {
    expect(taxYearOf('2026-04-05').key).toBe('tax-2025');
    expect(taxYearOf('2026-04-06').key).toBe('tax-2026');
  });
});

describe('periods to pick from', () => {
  const list = exportPeriods(new Date('2026-12-18T10:00:00Z'));
  it('offers this and last tax year, then the last 12 months, newest first', () => {
    expect(list.slice(0, 2).map((p) => p.label)).toEqual(['Tax year 2026–27', 'Tax year 2025–26']);
    const months = list.slice(2);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ key: '2026-12', from: '2026-12-01', to: '2026-12-31', label: 'December 2026' });
    expect(months[1].label).toBe('November 2026');
    expect(months[11].label).toBe('January 2026');
  });
  it('parses a month (incl. February in a leap year) and a tax year; rejects rubbish', () => {
    expect(parsePeriod('2028-02')).toMatchObject({ from: '2028-02-01', to: '2028-02-29' });
    expect(parsePeriod('tax-2025')).toMatchObject({ from: '2025-04-06', to: '2026-04-05', label: 'Tax year 2025–26' });
    expect(parsePeriod('2026-13')).toBeNull();
    expect(parsePeriod('nonsense')).toBeNull();
    expect(parsePeriod(undefined)).toBeNull();
  });
});

describe('the spreadsheet (CSV)', () => {
  it('has a header row and one row per invoice, money as plain pounds', () => {
    const csv = toCsv([row(), row({ number: 'INV-0002', totalPence: 123456, paidDate: '2026-11-20', status: 'Paid' })]);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe('Invoice number,Date,Customer,Job address,Total (£),Paid date,Status');
    expect(lines[1]).toBe('INV-0001,2026-11-03,Lena Landlord,"4 Elm Road, SE12 8AA",85.00,,Unpaid');
    expect(lines[2]).toBe('INV-0002,2026-11-03,Lena Landlord,"4 Elm Road, SE12 8AA",1234.56,2026-11-20,Paid');
  });
  it('quotes commas, quotes and new lines', () => {
    const csv = toCsv([row({ customer: 'Sam "the man" Smith', jobAddress: 'Flat 2\n4 Elm Road' })]);
    expect(csv).toContain('"Sam ""the man"" Smith","Flat 2\n4 Elm Road"');
  });
  it('never lets a cell start a spreadsheet formula', () => {
    const csv = toCsv([row({ customer: '=HYPERLINK("x")', jobAddress: '+44 Road' })]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")",'+44 Road`);
  });
  it('an empty period still has the header', () => {
    expect(toCsv([])).toBe('Invoice number,Date,Customer,Job address,Total (£),Paid date,Status\r\n');
  });
});

describe('totals', () => {
  const rows = [row({ totalPence: 10000, status: 'Paid', paidDate: '2026-11-10' }), row({ totalPence: 2500 }), row({ totalPence: 500, status: 'Overdue' })];
  it('invoiced, paid and unpaid', () => {
    expect(summarise(rows)).toEqual({ count: 3, invoicedPence: 13000, paidPence: 10000, unpaidPence: 3000 });
  });
  it('month by month for the last N months, newest first, empty months included', () => {
    const m = monthlyTotals([...rows, row({ date: '2026-09-30', totalPence: 700 })], new Date('2026-12-18T10:00:00Z'), 4);
    expect(m.map((x) => x.label)).toEqual(['December 2026', 'November 2026', 'October 2026', 'September 2026']);
    expect(m[0]).toMatchObject({ key: '2026-12', count: 0, invoicedPence: 0 });
    expect(m[1]).toMatchObject({ key: '2026-11', count: 3, invoicedPence: 13000, paidPence: 10000, unpaidPence: 3000 });
    expect(m[3]).toMatchObject({ invoicedPence: 700, unpaidPence: 700 });
  });
});

describe('months in a period', () => {
  it('a month is itself; a tax year runs April to April', () => {
    expect(periodMonths(parsePeriod('2026-11')!).map((m) => m.key)).toEqual(['2026-11']);
    const ty = periodMonths(parsePeriod('tax-2026')!);
    expect(ty[0]).toMatchObject({ key: '2026-04', from: '2026-04-06', to: '2026-04-30', label: '6–30 April 2026' });
    expect(ty[1].label).toBe('May 2026');
    expect(ty.at(-1)).toMatchObject({ key: '2027-04', from: '2027-04-01', to: '2027-04-05', label: '1–5 April 2027' });
    expect(ty).toHaveLength(13);
  });
});

describe('the message that goes with the files', () => {
  const period = parsePeriod('2026-11')!;
  it('names the period and gives the three totals', () => {
    const m = accountantMessage({ tradingName: 'Gary Gas', firstName: 'Gary', period, totals: { count: 3, invoicedPence: 13000, paidPence: 10000, unpaidPence: 3000 }, money: formatMoney });
    expect(m.title).toBe('Gary Gas invoices – November 2026');
    expect(m.text).toContain('all 3');
    expect(m.text).toContain('Invoiced: £130.00\nPaid: £100.00\nUnpaid: £30.00');
    expect(m.text.endsWith('Thanks, Gary')).toBe(true);
  });
  it('says so when there were none', () => {
    expect(accountantMessage({ tradingName: 'Gary Gas', firstName: '', period, totals: { count: 0, invoicedPence: 0, paidPence: 0, unpaidPence: 0 }, money: formatMoney }).text).toContain('No invoices for November 2026.');
  });
});
