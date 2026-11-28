import { describe, it, expect } from 'vitest';
import { jobTypeFromDigit, urgencyOf, JOB_LABELS } from '@/domain/jobs';
import { normalisePhone, phoneKind } from '@/domain/phone';
import { extractPostcode, outcodeOf } from '@/domain/postcode';
import { ackPhrase, isWithinAnsweringHours, isDigestDue, fixedClock } from '@/domain/time';
import { travelBand } from '@/domain/travel';
import { DEFAULT_SETTINGS } from '@/domain/types';

const s = DEFAULT_SETTINGS;

describe('jobs', () => {
  it('maps digits to job types', () => {
    expect(jobTypeFromDigit('1')).toBe('no_heat');
    expect(jobTypeFromDigit('3')).toBe('install');
    expect(jobTypeFromDigit('9')).toBeNull();
    expect(JOB_LABELS.install).toBe('New boiler / boiler quote');
  });
  it('ranks urgency', () => {
    expect(urgencyOf('no_heat')).toBe(1);
    expect(urgencyOf('install')).toBe(2);
    expect(urgencyOf('service_cert')).toBe(3);
    expect(urgencyOf(null)).toBe(5);
  });
});

describe('phone', () => {
  it('normalises UK numbers to E.164', () => {
    expect(normalisePhone('07700 900123')).toBe('+447700900123');
    expect(normalisePhone('0044 7700 900123')).toBe('+447700900123');
    expect(normalisePhone('+44 20 8318 1234')).toBe('+442083181234');
    expect(normalisePhone('hello')).toBeNull();
  });
  it('classifies phone kinds', () => {
    expect(phoneKind('+447700900123')).toBe('mobile');
    expect(phoneKind('07700900123')).toBe('mobile');
    expect(phoneKind('+442083181234')).toBe('landline');
    for (const w of ['anonymous', '+266696687', '', 'Restricted']) expect(phoneKind(w)).toBe('withheld');
  });
});

describe('postcode', () => {
  it('extracts postcodes from messy speech', () => {
    expect(extractPostcode("hi it's Mrs Patel, se9 4ab, no heating")).toBe('SE9 4AB');
    expect(extractPostcode('postcode S E 12 8 A B thanks')).toBe('SE12 8AB');
    expect(extractPostcode('SE128AB')).toBe('SE12 8AB');
    expect(extractPostcode('I live in SE12')).toBe('SE12');
    expect(extractPostcode('my boiler is broken')).toBeNull();
    expect(extractPostcode('call me on 07700900123')).toBeNull();
  });
  it('gets outcodes', () => {
    expect(outcodeOf('SE12 8AB')).toBe('SE12');
    expect(outcodeOf('SE12')).toBe('SE12');
  });
});

describe('time (Europe/London)', () => {
  it('builds the callback phrase', () => {
    expect(ackPhrase(new Date('2026-07-01T13:59:00Z'), s)).toBe('after 3pm today'); // 14:59 BST Wed
    expect(ackPhrase(new Date('2026-07-01T14:01:00Z'), s)).toBe('later today'); // 15:01 BST Wed – within hours, Gary missed it
    expect(ackPhrase(new Date('2026-12-04T15:30:00Z'), s)).toBe('later today'); // Fri 15:30 – inside hours, Gary missed it
    expect(ackPhrase(new Date('2026-12-04T19:30:00Z'), s)).toBe('on Monday after 3pm'); // Fri after hours
    expect(ackPhrase(new Date('2026-12-05T10:00:00Z'), s)).toBe('on Monday after 3pm'); // Sat
    expect(ackPhrase(new Date('2027-03-28T10:00:00Z'), s)).toBe('tomorrow after 3pm'); // Sun, clocks change
  });
  it('knows answering hours', () => {
    expect(isWithinAnsweringHours(new Date('2026-12-02T10:00:00Z'), s)).toBe(false);
    expect(isWithinAnsweringHours(new Date('2026-12-02T16:00:00Z'), s)).toBe(true);
    expect(isWithinAnsweringHours(new Date('2026-07-01T14:30:00Z'), s)).toBe(true); // 15:30 BST
  });
  it('knows when the digest is due', () => {
    expect(isDigestDue(new Date('2026-12-02T15:00:00Z'), null, s)).toBe(true);
    expect(isDigestDue(new Date('2026-12-02T14:59:00Z'), null, s)).toBe(false);
    expect(isDigestDue(new Date('2026-12-02T15:10:00Z'), new Date('2026-12-02T15:00:00Z'), s)).toBe(false);
    expect(isDigestDue(new Date('2026-12-03T15:00:00Z'), new Date('2026-12-02T15:00:00Z'), s)).toBe(true);
    expect(isDigestDue(new Date('2026-12-05T15:00:00Z'), null, s)).toBe(false); // Saturday
  });
  it('fixedClock returns the given instant', () => {
    expect(fixedClock('2026-12-02T10:00:00Z').now().toISOString()).toBe('2026-12-02T10:00:00.000Z');
  });
});

describe('travel bands', () => {
  it('bands minutes', () => {
    expect(travelBand(19, s)).toBe('green');
    expect(travelBand(20, s)).toBe('amber');
    expect(travelBand(40, s)).toBe('amber');
    expect(travelBand(41, s)).toBe('red');
    expect(travelBand(61, s)).toBe('outside');
    expect(travelBand(null, s)).toBe('unknown');
  });
});

describe('postcode extraction from speech (reader regression)', () => {
  it('ignores short words around a spelled-out postcode', () => {
    expect(extractPostcode("This is Tom Reed at 3 Hill Road, it's S E 3 7 A A, need a service")).toBe('SE3 7AA');
  });
});
