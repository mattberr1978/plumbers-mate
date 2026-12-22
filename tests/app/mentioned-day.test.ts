import { describe, expect, it } from 'vitest';
import { bookItHref, mentionedDay } from '@/app/(engineer)/inbox/[id]/mentioned-day';

// Mon 21 Dec 2026, 10am London (winter, so UTC = London).
const mon = new Date('2026-12-21T10:00:00Z');

describe('AP3: the day the caller mentioned', () => {
  it('reads "tomorrow" and "today" from when they got in touch', () => {
    expect(mentionedDay('Could you come tomorrow please', mon, mon)).toBe('2026-12-22');
    expect(mentionedDay('Any chance of today?', mon, mon)).toBe('2026-12-21');
  });

  it('reads a weekday as the next one after the message', () => {
    expect(mentionedDay('I am in on Thursday after 2', mon, mon)).toBe('2026-12-24');
    expect(mentionedDay('SATURDAY morning is best', mon, mon)).toBe('2026-12-26');
    // Said on a Monday, "Monday" means next week's.
    expect(mentionedDay('Monday would suit', mon, mon)).toBe('2026-12-28');
  });

  it('takes the first day named', () => {
    expect(mentionedDay('Wednesday or Friday, not tomorrow', mon, mon)).toBe('2026-12-23');
  });

  it('counts from the message, and drops a day that has already gone', () => {
    const fri = new Date('2026-12-25T10:00:00Z');
    expect(mentionedDay('tomorrow', mon, fri)).toBeNull();
    expect(mentionedDay('Thursday', mon, new Date('2026-12-23T18:00:00Z'))).toBe('2026-12-24');
  });

  it('says nothing when no day is named (or it is only part of a word)', () => {
    expect(mentionedDay('My boiler is leaking', mon, mon)).toBeNull();
    expect(mentionedDay('Sundays are fine, Mondayish', mon, mon)).toBeNull();
    expect(mentionedDay(null, mon, mon)).toBeNull();
  });

  it('opens Book it on that day, or plain Book it (best fits first) when none', () => {
    expect(bookItHref('abc', '2026-12-24')).toBe('/inbox/abc/book?pick=2026-12-24');
    expect(bookItHref('abc', null)).toBe('/inbox/abc/book');
  });
});
