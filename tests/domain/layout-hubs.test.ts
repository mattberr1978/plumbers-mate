import { describe, it, expect } from 'vitest';
import { blankAppliance, blankRecord, recordProblems, type Appliance, type GasSafetyRecord } from '@/domain/gsr';
import { gasCheckBadge, groupCustomers, recordNextStep, splitJobDays } from '@/domain/layout-hubs';

const done = (): Appliance => ({ ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes', inspected: 'yes', safetyDeviceCorrect: 'yes', ventilationSatisfactory: 'yes', flueVisual: 'pass', flueFlow: 'pass', serviced: 'no', safeToUse: 'yes' });
const full = (): GasSafetyRecord => ({
  ...blankRecord('2026-12-01'), landlordName: 'Lena Landlord', landlordAddress: '1 High St', propertyAddress: '4 Elm Rd', appliances: [done()],
  installation: { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' }, warningNoticeIssued: 'no',
  engineerSignature: [[[0.1, 0.2], [0.5, 0.6]]],
});

describe('Jobs: today first', () => {
  const days = [
    { date: '2026-12-08', later: false, label: 'Today' },
    { date: '2026-12-09', later: false, label: 'Tomorrow' },
    { date: '2026-12-11', later: false, label: 'Fri 11 Dec' },
    { date: '2026-12-20', later: true, label: 'Sun 20 Dec' },
  ];
  it('splits into Today, the rest of this week and after this week', () => {
    const s = splitJobDays(days, '2026-12-08');
    expect(s.today?.date).toBe('2026-12-08');
    expect(s.week.map((d) => d.date)).toEqual(['2026-12-09', '2026-12-11']);
    expect(s.later.map((d) => d.date)).toEqual(['2026-12-20']);
  });
  it('nothing today gives an empty Today', () => {
    const s = splitJobDays(days.slice(1), '2026-12-08');
    expect(s.today).toBeNull();
    expect(s.week).toHaveLength(2);
  });
});

describe('Customers: the hub', () => {
  it('groups landlords, agents and contractors first, then homeowners, dropping empty groups', () => {
    const list = [
      { name: 'Hana Home', kind: 'homeowner' as const },
      { name: 'Lena Landlord', kind: 'landlord' as const },
      { name: 'Acme Lettings', kind: 'agent' as const },
      { name: 'Build Co', kind: 'contractor' as const },
    ];
    const g = groupCustomers(list);
    expect(g.map((x) => x.title)).toEqual(['Landlords and agents', 'Homeowners']);
    expect(g[0].items.map((c) => c.name)).toEqual(['Lena Landlord', 'Acme Lettings', 'Build Co']);
    expect(groupCustomers(list.slice(0, 1)).map((x) => x.key)).toEqual(['homeowners']);
    expect(groupCustomers([])).toEqual([]);
  });
  it('gas check badge: overdue beats due, due inside 2 months, nothing further off or with no dates', () => {
    expect(gasCheckBadge(['2026-12-01', '2027-01-10'], '2026-12-08')).toBe('overdue');
    expect(gasCheckBadge(['2027-02-06', null], '2026-12-08')).toBe('due');
    expect(gasCheckBadge(['2027-02-07'], '2026-12-08')).toBeNull();
    expect(gasCheckBadge([null, undefined, 'rubbish'], '2026-12-08')).toBeNull();
    expect(gasCheckBadge(['2026-12-08'], '2026-12-08')).toBe('due');
  });
});

describe('Paperwork: what an unfinished record still needs', () => {
  it('a blank record needs its details first', () => {
    expect(recordNextStep(blankRecord('2026-12-01'))).toEqual({ label: 'Add the landlord and address', path: '/details' });
    expect(recordNextStep({ ...blankRecord('2026-12-01'), kind: 'homeowner' }).label).toBe('Add the customer and address');
  });
  it('then an appliance, then that appliance finished', () => {
    const r = { ...full(), appliances: [] };
    expect(recordNextStep(r)).toEqual({ label: 'Add an appliance', path: '/appliance/new' });
    expect(recordNextStep({ ...full(), appliances: [done(), { ...blankAppliance(), location: 'Lounge' }] })).toEqual({ label: 'Finish appliance 2 (Lounge)', path: '/appliance/1' });
  });
  it('then the installation checks (incl. the warning notice answer), then Sign it', () => {
    expect(recordNextStep({ ...full(), warningNoticeIssued: null })).toEqual({ label: 'Do the installation checks', path: '/installation' });
    expect(recordNextStep({ ...full(), engineerSignature: null })).toEqual({ label: 'Sign it', path: '/sign' });
  });
  it('a complete record is ready to send – the same answer as the record’s own checks', () => {
    expect(recordProblems(full())).toEqual([]);
    expect(recordNextStep(full())).toEqual({ label: 'Ready to send', path: '' });
  });
  it('a service record has the boiler and no installation checks', () => {
    const svc: GasSafetyRecord = { ...blankRecord('2026-12-01'), kind: 'service', landlordName: 'Sam', propertyAddress: '9 Oak Rd' };
    expect(recordNextStep(svc)).toEqual({ label: 'Add the boiler', path: '/appliance/new' });
    const boiler = { ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1' };
    expect(recordNextStep({ ...svc, appliances: [boiler] })).toEqual({ label: 'Finish the boiler', path: '/appliance/0' });
    const ready = { ...svc, appliances: [{ ...boiler, co: '8', safeToUse: 'yes' as const }], service: { cleaned: 'yes', seals: 'yes', burner: 'yes', heatExchanger: 'yes', condensate: 'yes' } as const };
    expect(recordNextStep(ready)).toEqual({ label: 'Sign it', path: '/sign' });
  });
  it('a service record with more than one appliance is never "Ready to send"', () => {
    const boiler = { ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1', co: '8', safeToUse: 'yes' as const };
    const two: GasSafetyRecord = { ...blankRecord('2026-12-01'), kind: 'service', landlordName: 'Sam', propertyAddress: '9 Oak Rd', appliances: [boiler, { ...boiler, location: 'Loft' }], service: { cleaned: 'yes', seals: 'yes', burner: 'yes', heatExchanger: 'yes', condensate: 'yes' }, engineerSignature: [[[0.1, 0.2], [0.5, 0.6]]] };
    expect(recordProblems(two)).toContain('Exactly one appliance (the boiler)');
    expect(recordNextStep(two)).toEqual({ label: 'Remove the extra appliance – one boiler per service record', path: '' });
  });
});
