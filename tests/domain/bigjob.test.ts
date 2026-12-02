import { describe, it, expect } from 'vitest';
import { bigJobLabel, conversionNote, isBigJob } from '@/domain/bigjob';

describe('big job rules', () => {
  it.each([
    'I need a quote for a new combi boiler',
    'Looking to get my old boiler replaced, SE3 7AA',
    'boiler replacement quote please',
    'I want to replace my boiler',
    'we have a back boiler and want it taken out',
    'can I convert from a regular boiler to a combi',
    "I'm a landlord with 4 properties in Lewisham and need new boilers quoting",
    'Looking for a quote on a new boiler install',
  ])('is a big job: %s', (t) => expect(isBigJob(t)).toBe(true));

  it.each([
    'my boiler has no heating',
    'I need my annual boiler service',
    'can you quote for a boiler service',
    'the boiler needs a new pump',
    'need a new boiler pressure gauge',
    "I'm a landlord with 4 properties in Lewisham and need gas safety certificates",
    'I own several flats in Catford, I am a landlord, need a boiler engineer',
    "I'm a landlord and need a gas safety certificate for my flat",
    'boiler repair quote please',
    'radiator is leaking',
  ])('is not a big job: %s', (t) => expect(isBigJob(t)).toBe(false));

  it('names the job in a few plain words', () => {
    expect(bigJobLabel('quote for a new combi boiler')).toBe('new combi quote');
    expect(bigJobLabel('want a new boiler')).toBe('new boiler quote');
    expect(bigJobLabel('I have a back boiler and want it changed')).toBe('boiler conversion');
    expect(bigJobLabel("I'm a landlord with 4 properties and need new boilers")).toBe('new boiler quote');
  });

  it('notes a likely copper cylinder when an old tank or back boiler is mentioned', () => {
    expect(conversionNote('we have a back boiler')).toBe('Conversion – copper cylinder likely');
    expect(conversionNote('old hot water tank in the airing cupboard')).toBe('Conversion – copper cylinder likely');
    expect(conversionNote('there is a cylinder upstairs')).toBe('Conversion – copper cylinder likely');
    expect(conversionNote('new combi please')).toBeNull();
  });
});
