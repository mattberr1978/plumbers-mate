import { describe, expect, it } from 'vitest';
import { installCylinderNote, installFacts, installSummary } from '@/domain/install-summary';

const a = { propertyType: 'bungalow' as const, bedrooms: 2, bathrooms: 2, boilerType: 'not_sure' as const, boilerLocation: '  ', timescale: 'just_looking' as const };

describe('install summary', () => {
  it('reads naturally', () => {
    expect(installFacts(a)).toBe('2-bed bungalow, 2 bathrooms, boiler type not sure, just looking');
    expect(installSummary(null, a)).toBe('New boiler quote: 2-bed bungalow, 2 bathrooms, boiler type not sure, just looking');
    expect(installSummary('Wants a quote.', a)).toBe('Wants a quote – 2-bed bungalow, 2 bathrooms, boiler type not sure, just looking');
  });
  it('does not repeat the facts when run again', () => {
    const once = installSummary('Wants a quote', a);
    expect(installSummary(once, a)).toBe(once);
  });
  it('notes a cylinder for regular and system boilers only', () => {
    expect(installCylinderNote({ ...a, boilerType: 'regular' })).toMatch(/cylinder/);
    expect(installCylinderNote({ ...a, boilerType: 'system' })).toMatch(/cylinder/);
    expect(installCylinderNote({ ...a, boilerType: 'combi' })).toBeNull();
  });
});
