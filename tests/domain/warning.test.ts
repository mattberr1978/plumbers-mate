import { describe, it, expect } from 'vitest';
import { ACTIONS, CLASSIFICATIONS, blankNotice, noticeProblems, noticeSections, riddorApplies, type WarningNotice } from '@/domain/warning';

const full = (): WarningNotice => ({
  ...blankNotice('2026-12-02'), classification: 'ID', customerName: 'Lena Landlord', propertyAddress: '4 Elm Rd', location: 'Kitchen', appliance: 'Boiler',
  whatsWrong: 'Flue leaking fumes', action: 'turned_off', permissionRefused: false, engineerSignature: [[[0.1, 0.2], [0.5, 0.5]]],
});

describe('gas warning notice', () => {
  it('only uses the two Gas Safe labels', () => {
    expect(CLASSIFICATIONS).toEqual({ ID: 'Immediately Dangerous (ID)', AR: 'At Risk (AR)' });
    expect(Object.keys(ACTIONS)).toEqual(['turned_off', 'disconnected', 'labelled']);
  });
  it('starts with nothing answered', () => {
    const p = noticeProblems(blankNotice('2026-12-02'));
    expect(p).toContain('Immediately Dangerous or At Risk');
    expect(p).toContain('Did the customer refuse permission to make it safe?');
    expect(p).toContain('Your signature');
  });
  it('is ready when complete; customer signature is optional', () => { expect(noticeProblems(full())).toEqual([]); });
  it('RIDDOR only counts for Immediately Dangerous', () => {
    expect(riddorApplies({ ...full(), riddor: true })).toBe(true);
    expect(riddorApplies({ ...full(), classification: 'AR', riddor: true })).toBe(false);
  });
  it('prints the classification, a refusal and RIDDOR', () => {
    const text = JSON.stringify(noticeSections({ ...full(), riddor: true, permissionRefused: true }));
    expect(text).toContain('IMMEDIATELY DANGEROUS (ID)');
    expect(text).toContain('REFUSED');
    expect(text).toContain('RIDDOR');
    expect(JSON.stringify(noticeSections(full()))).not.toContain('RIDDOR');
  });
});
