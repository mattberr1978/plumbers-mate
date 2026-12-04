import { describe, it, expect } from 'vitest';
import { demoBusinessDetails } from '@/domain/business';
import { blankAppliance, blankRecord, type Appliance, type GasSafetyRecord } from '@/domain/gsr';
import { FOOTER_TEXT, UNSAFE_RED, applianceCells, displayPhone, finalChecks, renderGsrPdf } from '@/lib/pdf/gsr';
import { readPdf, readPdfLayout } from './pdf-helpers';

const appliance = (n: number): Appliance => ({
  ...blankAppliance(), location: `Room ${n}`, type: 'Boiler', make: 'Demo Boilers', model: `Z${n}`, landlordsAppliance: 'yes', inspected: 'yes', flueType: 'Room sealed',
  pressureMbar: '20', co: '8', co2: '9.1', ratio: '0.0009', coHigh: '12', co2High: '9.4', ratioHigh: '0.0013', safetyDeviceCorrect: 'yes', ventilationSatisfactory: 'yes',
  flueVisual: 'pass', flueFlow: 'pass', serviced: 'yes', safeToUse: 'yes', visualOnly: 'no',
});
const record = (count: number): GasSafetyRecord => ({
  ...blankRecord('2026-12-01'), landlordName: 'Lena Landlord', landlordAddress: '1 High Street, London SE12 0AA', propertyAddress: '4 Elm Road, Flat A, SE12 9XX',
  ref: 'JOB-42', tenantName: 'Tom Tenant', tenantPhone: '+447700900456', notes: 'Boiler pressure topped up to 1.2 bar.',
  appliances: Array.from({ length: count }, (_, i) => appliance(i + 1)),
  installation: { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes', smokeAlarm: 'yes' },
  warningNoticeIssued: 'no', engineerName: 'Gary Gas', engineerSignature: [[[0.1, 0.2], [0.6, 0.5], [0.9, 0.3]]],
  receivedByName: 'Tom Tenant', receivedByPosition: 'tenant', customerSignature: [[[0.1, 0.6], [0.8, 0.4]]],
});
const render = (r: GasSafetyRecord, extra: Partial<Parameters<typeof renderGsrPdf>[1]> = {}) =>
  renderGsrPdf(demoBusinessDetails(), { record: r, number: 'GSR-0007', status: 'sent', customerPhone: '+447700900321', ...extra });

describe('gas safety record PDF – the real-thing layout', () => {
  it.each([1, 3, 6])('fits %i appliance(s) on one landscape A4 page', async (n) => {
    const p = await readPdf(await render(record(n)));
    expect(p.count).toBe(1);
    expect(p.pages[0].width).toBeCloseTo(841.89, 1);
    expect(p.pages[0].height).toBeCloseTo(595.28, 1);
    expect(p.text).toContain(`Room ${n}`);
  });

  it('puts the 7th appliance on a second landscape page with the tables continued', async () => {
    const p = await readPdf(await render(record(7)));
    expect(p.count).toBe(2);
    expect(p.pages[1].width).toBeCloseTo(841.89, 1);
    expect(p.pages[1].text).toContain('Room 7');
    expect(p.pages[1].text).not.toContain('Room 6');
    expect(p.pages[1].text).toContain('(continued)');
    for (const h of ['Manufacturer', 'Safe to use?', 'Defects identified']) expect(p.pages[1].text).toContain(h);
    expect(p.pages[1].text).toContain('Page 2 of 2');
  });

  it('prints every required block and field', async () => {
    const t = (await readPdf(await render(record(1)))).text;
    for (const s of [
      'Domestic Landlord Gas Safety Record', 'Date', '01/12/2026', 'Ref', 'JOB-42', 'Gas Safe Reg No', '000000', 'Record no.', 'GSR-0007',
      'Details of registered business', 'Gary Gas Heating Ltd', '1 Demo Street, Lee, London', 'SE12 0AA', '020 7946 0000',
      'Landlord / agent', 'Lena Landlord', '1 High Street, London', '07700 900321',
      'Details of site', 'Tom Tenant', '4 Elm Road, Flat A', 'SE12 9XX', '07700 900456',
      'Location', 'Type', 'Manufacturer', 'Model', 'Owned by landlord', 'Inspected?', 'Flue type', 'Room sealed', 'Demo Boilers',
      'Operating pressure (mbar) or heat input (kW)', '20 mbar', 'Safety devices operating correctly?', 'Satisfactory ventilation?',
      'Visual condition of flue & termination', 'Flue operation checks', 'Combustion analyser reading (ratio)', 'Serviced?', 'Safe to use?', 'Visual inspection only?',
      'Final check results', 'Gas tightness test', 'Main protective equipotential bonding', 'Emergency control accessible', 'Pipework visual inspection',
      'CO alarm fitted and working', 'Smoke / fire alarm fitted and working', 'Notes', 'Boiler pressure topped up to 1.2 bar.',
      'Defects identified', 'Remedial work details', 'Label & warning notice', 'Combustion performance readings – Low', 'High', 'CO (ppm)', 'CO₂ (%)', 'Ratio',
      '9.1', '0.0009', '12', '9.4', '0.0013',
      'Next inspection is due before:', '1 December 2027', 'Record issued by', 'Gas Safe licence no.', '0000000', 'Received by', 'Position', 'Tenant',
      'Gas Safety (Installation and Use) Regulations 1998', 'gassaferegister.co.uk', '0800 408 5500', 'Page 1 of 1',
    ]) expect(t, s).toContain(s);
  });

  it('homeowner records say so and show no landlord', async () => {
    const r = { ...record(1), kind: 'homeowner' as const, landlordName: 'Hana Homeowner', receivedByPosition: 'homeowner' as const };
    const t = (await readPdf(await render(r))).text;
    expect(t).toContain('Domestic Homeowner Gas Safety Record');
    expect(t).not.toContain('Landlord / agent');
    expect(t).toContain('Hana Homeowner');
    expect(t).toContain('Not set'); // no next-due date chosen
  });

  it('prints unsafe results in red and safe ones in normal ink', () => {
    const bad = { ...appliance(1), safeToUse: 'no' as const, defects: 'Flue spilling' };
    const cells = applianceCells(bad, 1, true, [{ number: 'GWN-0001', location: 'Room 1', appliance: 'Boiler Demo Boilers Z1' }]);
    expect(cells.inspection[8]).toMatchObject({ text: 'NO – UNSAFE', color: UNSAFE_RED });
    expect(cells.defects[3]).toMatchObject({ text: 'Yes – GWN-0001' });
    expect(applianceCells(appliance(1), 1, true, []).inspection[8]).toEqual({ text: 'Yes' });
    const r = record(1); r.installation.tightness = 'fail';
    expect(finalChecks(r)[0]).toEqual(['Gas tightness test', 'Fail', true]);
    expect(finalChecks(record(1))[0]).toEqual(['Gas tightness test', 'Pass', false]);
  });

  it('an unsafe record still prints, with the warning notice number', async () => {
    const r = record(2); r.appliances[1] = { ...r.appliances[1], safeToUse: 'no', defects: 'Flue spilling fumes', remedial: 'Turned off and labelled' }; r.installation.tightness = 'fail';
    const t = (await readPdf(await render(r, { notices: [{ number: 'GWN-0003', location: 'Room 2', appliance: 'Boiler Demo Boilers Z2' }] }))).text;
    for (const s of ['NO – UNSAFE', 'Fail', 'Flue spilling fumes', 'Turned off and labelled', 'Yes – GWN-0003']) expect(t).toContain(s);
  });

  it('an old draft without the new fields still prints, with blanks', async () => {
    const old = record(1);
    for (const k of ['ref', 'tenantName', 'tenantPhone', 'notes', 'receivedByName', 'receivedByPosition'] as const) delete old[k];
    delete old.installation.smokeAlarm;
    old.appliances[0] = { ...blankAppliance(), location: 'Kitchen', type: 'Hob' };
    const p = await readPdf(await render(old));
    expect(p.count).toBe(1);
    expect(p.text).toContain('Kitchen');
  });

  it('matches the stored layout (text positions) for the demo record', async () => {
    expect(await readPdfLayout(await render(record(2)))).toMatchSnapshot();
  });

  it('writes the footer in its own words', () => {
    expect(FOOTER_TEXT).toMatch(/visual inspection only/);
    expect(FOOTER_TEXT).toMatch(/flue are not inspected unless recorded/);
  });
  it('shows phone numbers the British way', () => {
    expect(displayPhone('+447700900321')).toBe('07700 900321');
    expect(displayPhone('+442079460000')).toBe('020 7946 0000');
    expect(displayPhone(null)).toBe('');
  });
});
