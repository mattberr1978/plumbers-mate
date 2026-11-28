import { describe, it, expect } from 'vitest';
import { featureOn, parseFeatureList, type FeatureDef } from '@/domain/features';

const REG = {
  newThing: { label: 'New thing', description: 'test', demo: true, live: false },
  oldThing: { label: 'Old thing', description: 'test', demo: true, live: true },
} satisfies Record<string, FeatureDef>;

const ctx = (over: Partial<Parameters<typeof featureOn>[1]> = {}) => ({ demo: false, overrides: {}, envOn: [], envOff: [], ...over });

describe('feature flags', () => {
  it('a new feature is on in the demo and off for real engineers by default', () => {
    expect(featureOn('newThing', ctx({ demo: true }), REG)).toBe(true);
    expect(featureOn('newThing', ctx({ demo: false }), REG)).toBe(false);
  });

  it('Matt can switch a feature on (or off) for one engineer', () => {
    expect(featureOn('newThing', ctx({ overrides: { newThing: true } }), REG)).toBe(true);
    expect(featureOn('oldThing', ctx({ overrides: { oldThing: false } }), REG)).toBe(false);
  });

  it('FEATURES_ON switches a feature on for everyone, FEATURES_OFF is a kill switch that beats everything', () => {
    expect(featureOn('newThing', ctx({ envOn: ['newThing'] }), REG)).toBe(true);
    expect(featureOn('oldThing', ctx({ envOff: ['oldThing'], overrides: { oldThing: true }, demo: true }), REG)).toBe(false);
  });

  it('unknown features are always off', () => {
    expect(featureOn('nope' as never, ctx({ demo: true, envOn: ['nope'] }), REG)).toBe(false);
  });

  it('parses comma lists from the environment', () => {
    expect(parseFeatureList(' bigJobAlert, reviewRequest ,,')).toEqual(['bigJobAlert', 'reviewRequest']);
    expect(parseFeatureList(undefined)).toEqual([]);
  });
});
