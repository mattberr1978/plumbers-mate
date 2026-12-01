import { describe, it, expect } from 'vitest';
import { applianceProblems, blankAppliance, blankRecord, copyForNextYear, nextDue, recordProblems, recordSections, type Appliance, type GasSafetyRecord } from '@/domain/gsr';

const done = (): Appliance => ({ ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes', inspected: 'yes', safetyDeviceCorrect: 'yes', ventilationSatisfactory: 'yes', flueVisual: 'pass', flueFlow: 'pass', serviced: 'no', safeToUse: 'yes' });
const full = (): GasSafetyRecord => ({
  ...blankRecord('2026-12-01'), landlordName: 'Lena Landlord', landlordAddress: '1 High St', propertyAddress: '4 Elm Rd, Flat A', appliances: [done()],
  installation: { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' }, warningNoticeIssued: 'no',
  engineerSignature: [[[0.1, 0.2], [0.5, 0.6]]],
});

describe('gas safety record rules', () => {
  it('starts with nothing answered – nothing is pre-ticked safe', () => {
    const a = blankAppliance();
    expect(a.safeToUse).toBeNull();
    expect(applianceProblems(a).length).toBeGreaterThan(5);
    expect(recordProblems(blankRecord('2026-12-01'))).toContain('At least one appliance');
  });
  it('a complete record has no problems', () => { expect(recordProblems(full())).toEqual([]); });
  it('needs the signature, installation checks and warning-notice answer', () => {
    const r = full(); r.engineerSignature = null; r.installation.coAlarm = null; r.warningNoticeIssued = null;
    const p = recordProblems(r).join('|');
    expect(p).toMatch(/signature/); expect(p).toMatch(/Installation/); expect(p).toMatch(/Warning notice/);
  });
  it('needs pressure or heat input, but not a combustion reading', () => {
    const a = done(); a.pressureMbar = ''; expect(applianceProblems(a)).toContain('the pressure or heat input');
    a.heatInputKw = '24'; expect(applianceProblems(a)).toEqual([]);
  });
  it('an unsafe appliance must say what the defect is', () => {
    const a = done(); a.safeToUse = 'no'; expect(applianceProblems(a)).toContain('what the defect is and what was done');
    a.defects = 'Flue leaking – turned off'; expect(applianceProblems(a)).toEqual([]);
  });
  it('next check is due 12 months later', () => { expect(nextDue('2026-12-01')).toBe('2027-12-01'); expect(nextDue('2028-02-29')).toBe('2029-02-28'); });
  it('copying last year keeps appliances and places, never results', () => {
    const c = copyForNextYear(full(), '2027-12-01');
    expect(c.appliances[0]).toMatchObject({ location: 'Kitchen', make: 'Demo', safeToUse: null, inspected: null, flueFlow: null, pressureMbar: '' });
    expect(c.engineerSignature).toBeNull(); expect(c.installation.tightness).toBeNull();
  });
  it('prints what HSE lists', () => {
    const text = JSON.stringify(recordSections(full()));
    for (const s of ['Lena Landlord', 'Kitchen', 'Defects and action taken', 'regulation 26(9)', 'Next check due by', '1 December 2027']) expect(text).toContain(s);
  });
});
