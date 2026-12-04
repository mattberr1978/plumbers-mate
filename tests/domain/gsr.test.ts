import { describe, it, expect } from 'vitest';
import { APPLIANCE_MAKES, APPLIANCE_TYPES, FLUE_TYPES, applianceProblems, copyAppliance, dueDate, blankService, serviceProblems, blankAppliance, blankRecord, copyForNextYear, nextDue, recordProblems, recordSections, skipUninspected, type Appliance, type GasSafetyRecord } from '@/domain/gsr';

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

describe('homeowner record', () => {
  const home = (): GasSafetyRecord => { const r = full(); r.kind = 'homeowner'; r.landlordAddress = ''; r.appliances[0].landlordsAppliance = null; return r; };
  it('needs no landlord address or landlord’s-appliance answer', () => { expect(recordProblems(home())).toEqual([]); });
  it('still needs a name and nothing pre-ticked', () => { const r = home(); r.landlordName = ''; r.installation.coAlarm = null; expect(recordProblems(r).join('|')).toMatch(/Homeowner name/); expect(recordProblems(r).join('|')).toMatch(/Installation/); });
  it('next check due is optional and only printed when given', () => {
    const r = home(); expect(dueDate(r)).toBeNull();
    expect(JSON.stringify(recordSections(r))).not.toContain('Next check due');
    r.nextDue = '2027-06-01'; expect(dueDate(r)).toBe('2027-06-01'); expect(JSON.stringify(recordSections(r))).toContain('1 June 2027');
  });
  it('has no landlord section when printed', () => { expect(JSON.stringify(recordSections(home()))).not.toContain('Landlord or agent'); });
  it('landlord records still always show a due date', () => { expect(dueDate(full())).toBe('2027-12-01'); });
});

describe('boiler service record', () => {
  const svc = (): GasSafetyRecord => ({
    ...blankRecord('2026-12-01'), kind: 'service', landlordName: 'Sam Customer', propertyAddress: '9 Oak Rd',
    appliances: [{ ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1', co: '8', safeToUse: 'yes' }],
    service: { cleaned: 'yes', seals: 'yes', burner: 'yes', heatExchanger: 'yes', condensate: 'yes' }, engineerSignature: [[[0.1, 0.2], [0.5, 0.6]]],
  });
  it('starts with nothing answered', () => { expect(Object.values(blankService()).every((v) => v === null)).toBe(true); });
  it('a complete service record has no problems and needs no installation checks', () => { expect(recordProblems(svc())).toEqual([]); expect(serviceProblems(svc().appliances[0], svc().service!)).toEqual([]); });
  it('needs every checklist answer, a reading, a verdict and exactly one appliance', () => {
    const r = svc(); r.service!.burner = null; r.appliances[0].co = ''; r.appliances[0].safeToUse = null;
    const p = recordProblems(r).join('|'); expect(p).toMatch(/burner/); expect(p).toMatch(/reading/); expect(p).toMatch(/safe to use/);
    const two = svc(); two.appliances.push(blankAppliance()); expect(recordProblems(two).join('|')).toMatch(/one appliance/);
  });
  it('an unsafe boiler must say what is wrong', () => { const r = svc(); r.appliances[0].safeToUse = 'no'; expect(recordProblems(r).join('|')).toMatch(/defect/); });
  it('prints the checklist and no due date unless given', () => {
    const t = JSON.stringify(recordSections(svc()));
    for (const s of ['Heat exchanger', 'Condensate', 'SAFE TO USE']) expect(t).toContain(s);
    expect(t).not.toContain('Next service due');
  });
  it('copying keeps the boiler, never the results', () => {
    const c = copyForNextYear(svc(), '2027-12-01'); expect(c.kind).toBe('service');
    expect(c.appliances[0]).toMatchObject({ make: 'Demo', co: '', safeToUse: null }); expect(c.service).toEqual(blankService());
  });
});

describe('full-page record helpers (R5)', () => {
  it('splits the postcode off the end of an address', async () => {
    const { splitPostcode } = await import('@/domain/gsr');
    expect(splitPostcode('4 Elm Road, Flat A, SE12 9XX')).toEqual({ address: '4 Elm Road, Flat A', postcode: 'SE12 9XX' });
    expect(splitPostcode('1 Demo Street, Lee, London se120aa')).toEqual({ address: '1 Demo Street, Lee, London', postcode: 'SE12 0AA' });
    expect(splitPostcode('Somewhere without one')).toEqual({ address: 'Somewhere without one', postcode: '' });
  });
  it('finds the warning notice for an appliance by where and what it is', async () => {
    const { noticeFor } = await import('@/domain/gsr');
    const a = done();
    expect(noticeFor(a, [{ number: 'GWN-0002', location: 'Hall', appliance: 'Fire' }, { number: 'GWN-0003', location: 'Kitchen', appliance: 'Boiler Demo X1' }])).toBe('GWN-0003');
    expect(noticeFor(a, [{ number: 'GWN-0004', location: 'kitchen', appliance: 'something renamed' }])).toBe('GWN-0004');
    expect(noticeFor(a, [])).toBeNull();
  });
  it('new answers are optional: an old record is still complete without them, and nothing new is pre-ticked', () => {
    expect(recordProblems(full())).toEqual([]);
    const a = blankAppliance();
    expect(a.visualOnly).toBeUndefined();
    expect(blankRecord('2026-12-01').receivedByPosition).toBeUndefined();
  });
  it('copying for next year never copies the new results, notes or who received it', () => {
    const r = { ...full(), notes: 'n', receivedByName: 'Tom', tenantName: 'Tom', ref: 'J1' };
    r.appliances[0] = { ...r.appliances[0], visualOnly: 'yes', coHigh: '9', remedial: 'x' };
    const c = copyForNextYear(r, '2027-12-01');
    expect(c).not.toHaveProperty('notes'); expect(c).not.toHaveProperty('receivedByName'); expect(c).not.toHaveProperty('ref');
    expect(c.appliances[0]).not.toHaveProperty('visualOnly'); expect(c.appliances[0]).not.toHaveProperty('coHigh');
  });
});

describe('appliance form helpers (C8)', () => {
  it('if it wasn’t inspected, the remaining checks are skipped', () => {
    const a: Appliance = { ...blankAppliance(), location: 'Lounge', type: 'Fire', landlordsAppliance: 'no', inspected: 'no' };
    expect(applianceProblems(a)).toEqual([]);
    expect(applianceProblems({ ...a, location: '' })).toEqual(['where it is']);
    const r = { ...full(), appliances: [done(), a] };
    expect(recordProblems(r)).toEqual([]);
    const printed = JSON.stringify(recordSections(r)[3]);
    expect(printed).toContain('Not inspected');
    expect(printed).not.toContain('Flue flow');
  });
  it('skipping clears any check answers that were given before', () => {
    const a = skipUninspected({ ...done(), inspected: 'no' });
    expect([a.safeToUse, a.flueVisual, a.serviced, a.pressureMbar]).toEqual([null, null, null, '']);
    expect(a).toMatchObject({ location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1' });
    expect(skipUninspected(done())).toEqual(done());
  });
  it('copying an appliance keeps what it is, never where or any result', () => {
    const c = copyAppliance(done());
    expect(c).toEqual({ ...blankAppliance(), type: 'Boiler', make: 'Demo', model: 'X1', flueType: 'Room sealed' });
  });
  it('has tap-to-pick lists for makes, types and flues', () => {
    expect(APPLIANCE_MAKES).toContain('Worcester Bosch');
    expect(APPLIANCE_TYPES).toEqual(['Combi boiler', 'System boiler', 'Regular boiler', 'Hob', 'Cooker', 'Fire', 'Water heater']);
    expect(FLUE_TYPES).toEqual(['Room sealed fan flue', 'Open flue', 'Flueless', 'Balanced flue']);
  });
  it('prints the tenant’s name and the landlord an agent acts for, when given', () => {
    const printed = JSON.stringify(recordSections({ ...full(), tenantName: 'Tom Tenant', tenantPhone: '+447700900322', ownerName: 'Lena Landlord' })[0]);
    expect(printed).toContain('Tom Tenant');
    expect(printed).toContain('Lena Landlord');
    expect(printed).not.toContain('+447700900322');
  });
});
