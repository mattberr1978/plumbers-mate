import { describe, expect, it } from 'vitest';
import { callerTitle, problemTitle } from '@/domain/job-title';

describe('callerTitle', () => {
  it('uses the name when there is one', () => {
    expect(callerTitle({ customerName: 'Sue Marsh', phoneKind: 'mobile', outcode: 'SE13', postcode: null })).toBe('Sue Marsh');
  });
  it('says where they are when there is no name', () => {
    expect(callerTitle({ customerName: null, phoneKind: 'mobile', outcode: 'SE13', postcode: 'SE13 5HZ' })).toBe('Caller in SE13');
  });
  it('falls back to "No name given"', () => {
    expect(callerTitle({ customerName: null, phoneKind: 'mobile', outcode: null, postcode: null })).toBe('No name given');
    expect(callerTitle({ customerName: '  ', phoneKind: 'landline', outcode: null, postcode: null })).toBe('No name given');
  });
  it('says "Withheld number" for a withheld caller, never "Caller in null"', () => {
    expect(callerTitle({ customerName: null, phoneKind: 'withheld', outcode: null, postcode: null })).toBe('Withheld number');
  });
});

describe('problemTitle', () => {
  it('names a gas smell first', () => {
    expect(problemTitle({ jobType: 'other', flags: ['gas_smell'] })).toBe('Gas smell');
    expect(problemTitle({ jobType: 'no_heat', flags: ['no_heat', 'gas_smell'] })).toBe('Gas smell');
  });
  it('uses the job type otherwise', () => {
    expect(problemTitle({ jobType: 'no_heat', flags: [] })).toBe('No heating or hot water');
    expect(problemTitle({ jobType: 'other', flags: [] })).toBe('Other job');
  });
  it('says "Enquiry" when there is no job type', () => {
    expect(problemTitle({ jobType: null, flags: [] })).toBe('Enquiry');
  });
});
