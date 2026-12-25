import { describe, expect, it } from 'vitest';
import { NO_RATES } from '@/domain/contract-pay';
import { buildTally, finishedText, portalText, type TallyStop } from '@/domain/tally';

const RATES = { lgsr: 2400, service: 2400, repair: 6150, other: 0, noAccess: 0 };
let n = 0;
const stop = (over: Partial<TallyStop> = {}): TallyStop => ({ id: String(++n), ref: `MR${100 + n}`, address: `${n} Elm Road, SE12 9XX`, jobType: 'lgsr', status: 'todo', reason: null, finishedAt: null, payPence: null, ...over });
const at = (hhmm: string, day = '2026-12-17') => new Date(`${day}T${hhmm}:00Z`);
const make = (stops: TallyStop[], contract: Parameters<typeof buildTally>[0]['contract'] = { cisRate: 20, rates: RATES }) => buildTally({ day: '2026-12-17', title: 'Balham', stops, contract });

const A = stop({ ref: 'JN1', address: '4 Elm Road, SE12 9XX', status: 'done', finishedAt: at('09:20'), payPence: 2400 });
const B = stop({ ref: 'JN2', address: '3 Lee Road, SE12 8AA', status: 'done', jobType: 'repair', finishedAt: at('11:05'), payPence: 6150 });
const C = stop({ ref: null, address: '8 Ash Close, SE12 8QQ', status: 'no_access', reason: 'Card left', finishedAt: at('10:00'), payPence: 0 });
const D = stop({ ref: 'JN4', address: '9 Ash Close, SE12 8QQ', status: 'later' });

describe('the tally', () => {
  it('counts done, no access and not done (Later is not done), in the order they were finished', () => {
    const t = make([D, B, A, C]);
    expect([t.total, t.done.map((s) => s.ref), t.noAccess.length, t.notDone.map((s) => s.ref)]).toEqual([4, ['JN1', 'JN2'], 1, ['JN4']]);
  });

  it('groups done jobs by type with amounts; types with none are left out', () => {
    expect(make([A, B, C, D]).groups).toEqual([
      { jobType: 'lgsr', label: 'Gas safety check', done: 1, pence: 2400 },
      { jobType: 'repair', label: 'Repair', done: 1, pence: 6150 },
    ]);
  });

  it.each([[20, 1710, 6840], [30, 2565, 5985], [0, 0, 8550]])('CIS %i%%', (cisRate, cis, net) => {
    expect(make([A, B], { cisRate, rates: RATES }).pay).toEqual({ gross: 8550, cisRate, cis, net, noAccess: 0 });
  });

  it('rounds CIS to the penny on the day\'s total, and before = CIS + after', () => {
    const odd = [1, 2, 3].map(() => stop({ status: 'done', payPence: 2433, finishedAt: at('10:00') }));
    const pay = make(odd).pay!; // 20% of £72.99 = £14.598
    expect(pay).toMatchObject({ gross: 7299, cis: 1460, net: 5839 });
    expect(pay.cis + pay.net).toBe(pay.gross);
  });

  it('counts paid no-access visits in the total', () => {
    const t = make([A, { ...C, payPence: 500 }]);
    expect(t.pay).toMatchObject({ gross: 2900, noAccess: 500, net: 2320 });
    expect(portalText(t)).toContain('No access: 1, £5.00');
  });

  it('no contract → no money; a contract with no rates → no money and says rates are missing', () => {
    expect(make([A], null)).toMatchObject({ pay: null, ratesMissing: false });
    expect(make([{ ...A, payPence: 0 }], { cisRate: 20, rates: NO_RATES })).toMatchObject({ pay: null, ratesMissing: true });
  });
});

describe('the text for the portal', () => {
  it('has every job with ref, address, type, result, time and reason, then the totals', () => {
    expect(portalText(make([A, B, C, D]))).toBe([
      'Thu 17 Dec 2026 - Balham', '',
      'DONE (2)',
      'JN1 - 4 Elm Road, SE12 9XX - Gas safety check - Done 09:20',
      'JN2 - 3 Lee Road, SE12 8AA - Repair - Done 11:05', '',
      'NO ACCESS (1)',
      '8 Ash Close, SE12 8QQ - Gas safety check - No access 10:00 - Card left', '',
      'NOT DONE (1)',
      'JN4 - 9 Ash Close, SE12 8QQ - Gas safety check - Not done', '',
      'TOTALS', 'Done: 2', 'Gas safety check: 1, £24.00', 'Repair: 1, £61.50', 'No access: 1', 'Not done: 1',
      'Total before CIS: £85.50', 'CIS 20%: £17.10', 'Total after CIS: £68.40',
    ].join('\n'));
  });

  it('leaves out empty sections, missing refs and titles, with no stray dashes or "null"', () => {
    const text = portalText(buildTally({ day: '2026-12-17', title: '', contract: null, stops: [{ ...A, ref: null }] }));
    expect(text.split('\n').slice(0, 4)).toEqual(['Thu 17 Dec 2026', '', 'DONE (1)', '4 Elm Road, SE12 9XX - Gas safety check - Done 09:20']);
    expect(text).not.toMatch(/null|undefined|NO ACCESS|NOT DONE|£|- -|^-/m);
  });

  it('without money still counts mixed job types', () => {
    const text = portalText(make([A, B], null));
    expect(text).toContain('Gas safety check: 1\nRepair: 1');
    expect(text).not.toContain('£');
  });

  it('paid gross says so and shows no CIS sums', () => {
    const text = portalText(make([A], { cisRate: 0, rates: RATES }));
    expect(text).toContain('Total: £24.00 (no CIS taken)');
    expect(text).not.toMatch(/before CIS|CIS 0/);
  });

  it('never calls itself an invoice, and an empty day still reads properly', () => {
    expect(portalText(make([A, B, C, D]))).not.toMatch(/invoice|bill/i);
    expect(portalText(make([]))).toContain('Done: 0');
  });

  it('times are UK time, and a job finished on another day shows its date', () => {
    expect(finishedText(new Date('2026-07-01T09:20:00Z'), '2026-07-01')).toBe('10:20');
    expect(finishedText(at('09:10', '2026-12-18'), '2026-12-17')).toBe('18 Dec 09:10');
    expect(finishedText(null, '2026-12-17')).toBe('');
  });
});
