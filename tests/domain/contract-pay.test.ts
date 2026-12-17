import { describe, expect, it } from 'vitest';
import { afterCis, money, payGap, pounds, stopPay, taxMonth, weekStart } from '@/domain/contract-pay';
import { jobTypeOf, parseList } from '@/domain/route-day';

const rates = { lgsr: 2400, service: 2400, repair: 6150, other: 0, noAccess: 0 };

describe('contract pay', () => {
  it('a done LGSR earns the LGSR rate; no access earns the no-access rate; not done earns nothing yet', () => {
    expect(stopPay(rates, 'lgsr', 'done')).toBe(2400);
    expect(stopPay(rates, 'repair', 'done')).toBe(6150);
    expect(stopPay({ ...rates, noAccess: 1000 }, 'lgsr', 'no_access')).toBe(1000);
    expect(stopPay(rates, 'lgsr', 'todo')).toBeNull();
  });
  it('CIS at 20% off £168 leaves £134.40', () => {
    expect(afterCis(16800, 20)).toEqual({ cis: 3360, net: 13440 });
    expect(afterCis(16800, 0)).toEqual({ cis: 0, net: 16800 });
  });
  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14'); // Thu
    expect(weekStart('2026-12-14')).toBe('2026-12-14'); // Mon
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // Sun
  });
  it('tax months run from the 6th to the 5th', () => {
    expect(taxMonth('2026-12-17')).toEqual({ from: '2026-12-06', to: '2027-01-05' });
    expect(taxMonth('2027-01-05')).toEqual({ from: '2026-12-06', to: '2027-01-05' });
    expect(taxMonth('2026-01-03')).toEqual({ from: '2025-12-06', to: '2026-01-05' });
  });
  it('money in and out', () => {
    expect(money(123450)).toBe('£1,234.50');
    expect(pounds('£24.50')).toBe(2450);
    expect(pounds('24')).toBe(2400);
    expect(pounds('')).toBe(0);
    expect(pounds('abc')).toBeNull();
  });
  it('a payment more than £1 under what should arrive is short', () => {
    expect(payGap(13440, 13440)).toEqual({ gap: 0, short: false, over: false });
    expect(payGap(13440, 11520).short).toBe(true);
    expect(payGap(13440, 13400).short).toBe(false);
  });
});

describe('job types and privacy on pasted lists', () => {
  it('reads the job type from the line and leaves it out of the address', () => {
    expect(jobTypeOf('LGSR 4 Elm Road')).toBe('lgsr');
    expect(jobTypeOf('repair – no heating')).toBe('repair');
    expect(jobTypeOf('12 Oak Lane')).toBeNull();
    const [a, b] = parseList('JN12345, 4 Elm Road, SE12 9XX, AM, LGSR\n8 Ash Close SE12 8QQ repair PM');
    expect(a).toMatchObject({ ref: 'JN12345', jobType: 'lgsr', slot: 'am', postcode: 'SE12 9XX' });
    expect(a.address).not.toMatch(/LGSR/);
    expect(b).toMatchObject({ jobType: 'repair', slot: 'pm' });
  });
  it('never keeps a phone number from the list', () => {
    const [a] = parseList('4 Elm Road, SE12 9XX, 07700 900123, AM');
    expect(a.address).not.toMatch(/07700/);
    const [b] = parseList('address,postcode,type\n"9 Lee Road, 020 8318 1234",SE12 8AA,Service');
    expect(b.address).not.toMatch(/8318/);
    expect(b.jobType).toBe('service');
  });
});
