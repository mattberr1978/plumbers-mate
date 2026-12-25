import { describe, expect, it } from 'vitest';
import { DIVERTS, dialLink, divertOff, divertOn, isIphone } from '@/domain/divert';
import { answerphoneToggle, callStatus, promise, statusLabel } from '@/domain/availability';
import { DEFAULT_SETTINGS } from '@/domain/types';

describe('divert codes', () => {
  it('are the UK network codes, with the # made safe for a link', () => {
    expect(DIVERTS.map((d) => divertOn(d.code, '+447700900100'))).toEqual(['**61*+447700900100#', '**67*+447700900100#', '**62*+447700900100#']);
    expect(DIVERTS.map((d) => divertOff(d.code))).toEqual(['##61#', '##67#', '##62#']);
    expect(dialLink('##61#')).toBe('tel:%23%2361%23');
  });
  it('knows an iPhone, which blocks these links', () => {
    expect(isIphone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)')).toBe(true);
    expect(isIphone('Mozilla/5.0 (Linux; Android 15; Pixel 8)')).toBe(false);
  });
});

describe('with divert on', () => {
  const s = { ...DEFAULT_SETTINGS, divertCalls: true };
  const inHours = new Date('2026-12-02T16:00:00Z');
  it('the app never rings him, but his hours still set the promise', () => {
    expect(callStatus(inHours, s)).toMatchObject({ ringThrough: false, reason: 'divert' });
    expect(promise(inHours, s)).toBe(promise(inHours, DEFAULT_SETTINGS));
    expect(statusLabel(inHours, s).text).toBe('Calls you miss get a text back');
    expect(answerphoneToggle(inHours, s).answerphoneOn).toBe(true);
  });
  it('away still says away', () => {
    expect(callStatus(inHours, { ...s, away: { until: '2026-12-08' } }).reason).toBe('away');
  });
});
