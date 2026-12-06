import { describe, it, expect } from 'vitest';
import { CONTACT_WAYS, JOB_KINDS, heardAboutFor, jobKind, kindLength, kindSlot, slotTimes, whenWarnings } from '@/domain/new-job';

const MON_FRI = [1, 2, 3, 4, 5];

describe('add a job yourself – what and how', () => {
  it('has the six job chips with their lengths', () => {
    expect(JOB_KINDS.map((k) => k.label)).toEqual(['Breakdown', 'Boiler service', 'Landlord gas check', 'New boiler quote', 'Install', 'Other']);
    expect(kindLength(jobKind('install')!)).toBe('all day');
    expect(kindLength(jobKind('service')!)).toBe('about 1 hour');
    expect(jobKind('quote')!.jobType).toBe('install');
    expect(jobKind('nonsense')).toBeNull();
    expect(kindSlot('install')).toBe('allday');
    expect(kindSlot('service')).toBeNull();
  });

  it('has the five ways to get in touch; only Recommended feeds "how did you hear"', () => {
    expect(CONTACT_WAYS.map((c) => c.label)).toEqual(['Phone', 'WhatsApp', 'In person', 'Recommended', 'Other']);
    expect(heardAboutFor('recommended')).toBe('recommendation');
    expect(heardAboutFor('whatsapp')).toBeNull();
    expect(heardAboutFor(null)).toBeNull();
  });
});

describe('add a job yourself – warnings (never a block)', () => {
  it('works out the minutes a slot or exact time covers', () => {
    expect(slotTimes('morning')).toEqual({ from: 480, to: 720 });
    expect(slotTimes('exact', '09:00', 60)).toEqual({ from: 540, to: 600 });
  });

  it('warns about a clash with another job that day', () => {
    const booked = [{ date: '2026-12-03', from: 480, to: 720, name: 'Sam Patel' }];
    expect(whenWarnings({ date: '2026-12-03', slot: 'exact', time: '09:00', minutes: 60 }, MON_FRI, booked)).toEqual(['Clashes with Sam Patel (Thu 3 Dec)']);
    expect(whenWarnings({ date: '2026-12-03', slot: 'exact', time: '12:00', minutes: 60 }, MON_FRI, booked)).toEqual([]);
    expect(whenWarnings({ date: '2026-12-04', slot: 'morning' }, MON_FRI, booked)).toEqual([]);
  });

  it('warns when it is outside his days or hours', () => {
    expect(whenWarnings({ date: '2026-12-05', slot: 'morning' }, MON_FRI, [])).toEqual(['Outside your hours (Mon–Fri 8am–6pm)']);
    expect(whenWarnings({ date: '2026-12-03', slot: 'evening' }, MON_FRI, [])).toHaveLength(1);
    expect(whenWarnings({ date: '2026-12-03', slot: 'exact', time: '07:00', minutes: 60 }, MON_FRI, [])).toHaveLength(1);
    expect(whenWarnings({ date: '2026-12-03', slot: 'allday' }, MON_FRI, [])).toEqual([]);
  });
});
