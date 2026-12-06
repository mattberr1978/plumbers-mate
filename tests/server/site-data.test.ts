import { describe, it, expect } from 'vitest';
import { areaFromSlug, areaSlug, siteFaqs, siteStatusLine } from '@/server/site-data';
import { DEFAULT_SETTINGS, type EngineerSettings } from '@/domain/types';

// Default hours: weekdays 3pm–7pm. Mon 7 Dec 2026 is a Monday (GMT, so UTC = London).
const s: EngineerSettings = DEFAULT_SETTINGS;

describe('website live status line (W2)', () => {
  it('on a job before his hours start: call back after 3pm', () => {
    expect(siteStatusLine(new Date('2026-12-07T10:00:00Z'), s, 'Gary')).toEqual({ text: 'Gary’s on a job – he’ll call you back after 3pm', tone: 'busy' });
  });

  it('free to talk during his hours', () => {
    expect(siteStatusLine(new Date('2026-12-07T16:00:00Z'), s, 'Gary')).toEqual({ text: 'Gary’s free to talk now', tone: 'free' });
  });

  it('evening: off now, call back tomorrow', () => {
    expect(siteStatusLine(new Date('2026-12-07T20:00:00Z'), s, 'Gary').text).toBe('Gary’s finished for today – he’ll call you back tomorrow after 3pm');
  });

  it('weekend: call back on Monday', () => {
    expect(siteStatusLine(new Date('2026-12-05T11:00:00Z'), s, 'Gary').text).toBe('Gary’s off today – he’ll call you back on Monday after 3pm');
  });

  it('away: says until when', () => {
    expect(siteStatusLine(new Date('2026-12-07T16:00:00Z'), { ...s, away: { until: '2027-01-11' } }, 'Gary')).toEqual({ text: 'Away until Mon 11 Jan', tone: 'away' });
  });

  it('busy today (answerphone on): on a job', () => {
    const busy = { ...s, override: { mode: 'busy' as const, until: '2026-12-08T00:00:00Z' } };
    expect(siteStatusLine(new Date('2026-12-07T16:00:00Z'), busy, 'Gary')).toMatchObject({ tone: 'busy', text: 'Gary’s on a job – he’ll call you back tomorrow after 3pm' });
  });

  it('no hours set: as soon as possible', () => {
    expect(siteStatusLine(new Date('2026-12-07T16:00:00Z'), { ...s, answeringHours: [] }, 'Gary').text).toBe('Gary’s on a job – he’ll call you back as soon as possible');
  });
});

describe('area pages (W2)', () => {
  const areas = ['Lee', 'Lewisham', 'Hither Green'];
  it('turns area names into web addresses', () => {
    expect(areaSlug('Hither Green')).toBe('hither-green');
    expect(areaSlug('Lewisham')).toBe('lewisham');
  });
  it('finds the area for an address, and nothing for an unknown one', () => {
    expect(areaFromSlug(areas, 'hither-green')).toBe('Hither Green');
    expect(areaFromSlug(areas, 'HITHER-GREEN')).toBe('Hither Green');
    expect(areaFromSlug(areas, 'croydon')).toBeNull();
  });
});

describe('website FAQ (W2)', () => {
  const faqs = siteFaqs({ first: 'Gary', areas: ['Lee', 'Lewisham', 'Catford'], gasSafeNumber: '000000' });
  it('answers the common questions', () => {
    const qs = faqs.map((f) => f.q);
    expect(qs).toContain('How long does a boiler service take?');
    expect(qs).toContain('How often do I need a landlord gas safety certificate?');
    expect(qs).toContain('What areas do you cover?');
    expect(faqs.find((f) => f.q.startsWith('How long'))!.a).toMatch(/about an hour/i);
    expect(faqs.find((f) => f.q.startsWith('How often'))!.a).toMatch(/every 12 months/);
    expect(faqs.find((f) => f.q.startsWith('What areas'))!.a).toMatch(/Lee, Lewisham and Catford/);
  });
  it('leaves price questions out until Gary tells us (Assumed)', () => {
    expect(faqs.some((f) => /free|price|cost|£/i.test(f.q))).toBe(false);
  });
});
