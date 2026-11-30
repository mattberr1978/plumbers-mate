import { describe, expect, it } from 'vitest';
import { FEATURES } from '@/domain/features';
import { isFeatureOn } from '@/server/features';
import { gasAppText } from '@/server/gasapp';

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.copyToGasApp).toMatchObject({ demo: true, live: false });
});

it('flag off = off; flag on = on', () => {
  expect(isFeatureOn({ settings: { features: { copyToGasApp: false } } } as never, 'copyToGasApp')).toBe(false);
  expect(isFeatureOn({ settings: { features: { copyToGasApp: true } } } as never, 'copyToGasApp')).toBe(true);
});

describe('gasAppText', () => {
  it('lays out a full enquiry in GasApp order, labelled, one per line', () => {
    const text = gasAppText({
      customerName: 'Dave Hart', address: '12 Example Road, Lee', postcode: 'SE12 8AA', customerPhone: '+447700900813',
      jobType: 'install', boilerMake: 'Worcester', summary: 'Old boiler has died', booked: 'Tue 1 Dec, morning',
    });
    expect(text).toBe([
      'Name: Dave Hart',
      'Address: 12 Example Road',
      'Lee',
      'Postcode: SE12 8AA',
      'Contact number: 07700 900813',
      'Job type: New boiler / boiler quote',
      'Boiler: Worcester',
      'Notes: Old boiler has died. Booked: Tue 1 Dec, morning',
    ].join('\n'));
  });

  it('leaves out empty fields', () => {
    expect(gasAppText({ customerName: null, address: null, postcode: 'SE12 8AA', customerPhone: null, jobType: null, boilerMake: null, summary: '  ', booked: null }))
      .toBe('Postcode: SE12 8AA');
  });

  it('never copies a withheld number', () => {
    expect(gasAppText({ customerName: 'Sam', customerPhone: null })).toBe('Name: Sam');
  });
});
