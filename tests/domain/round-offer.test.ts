import { describe, expect, it } from 'vitest';
import { addressList, choiceNumber, choicesText, isOther, nudgeText, offerText, windowWords } from '@/domain/round-offer';

describe('SR2 offer words', () => {
  it('2-hour windows', () => {
    expect(windowWords('09:00')).toBe('9–11am');
    expect(windowWords('11:00')).toBe('11am–1pm');
    expect(windowWords('12:00')).toBe('12–2pm');
    expect(windowWords('10:30')).toBe('10:30am–12:30pm');
  });

  it('the offer for one boiler service', () => {
    expect(offerText({ business: 'Gary Gas', first: 'Gary', area: 'Lee', date: '2028-01-11', time: '09:00', addresses: ['12 Burnt Ash Hill'], gasSafety: false }))
      .toBe("Gary Gas: your boiler service is due. Gary's in Lee on Tue 11 Jan – can he come 9–11am? Reply YES to book, or OTHER for a different day.");
  });

  it('one gas safety check keeps its expiry date', () => {
    expect(offerText({ business: 'Gary Gas', first: 'Gary', area: 'SE12', date: '2028-01-11', time: '10:00', addresses: ['4 Elm Road'], gasSafety: true }))
      .toBe("Gary Gas: your gas safety check is due. Gary's in SE12 on Tue 11 Jan – can he come 10am–12pm? Your certificate keeps its current expiry date. Reply YES to book, or OTHER for a different day.");
  });

  it('a landlord gets one text for all their properties', () => {
    expect(offerText({ business: 'Gary Gas', first: 'Gary', area: 'Lee', date: '2028-01-11', time: '09:00', addresses: ['1 A Rd', '2 B Rd', '3 C Rd'], gasSafety: true }))
      .toBe('Gary Gas: the gas safety checks at 1 A Rd, 2 B Rd and 3 C Rd are due. Gary can do them all on Tue 11 Jan from 9am. Your certificates keep their current expiry dates. Reply YES to book, or OTHER for a different day.');
  });

  it('lists at most 4 addresses', () => {
    expect(addressList(['1 A', '2 B', '3 C', '4 D', '5 E', '6 F'])).toBe('1 A, 2 B, 3 C, 4 D and 2 more');
    expect(addressList(['1 A', '2 B'])).toBe('1 A and 2 B');
    expect(addressList(['1 A'])).toBe('1 A');
  });

  it('the nudge', () => {
    expect(nudgeText({ business: 'Gary Gas', first: 'Gary', date: '2028-01-11', time: '09:00' }))
      .toBe('Gary Gas: just checking – can Gary come on Tue 11 Jan, 9–11am? Reply YES to book, or OTHER for a different day.');
  });

  it('two other choices, one, or none', () => {
    expect(choicesText({ business: 'Gary Gas', first: 'Gary', choices: [{ date: '2028-01-18', time: '11:00' }, { date: '2027-12-28', time: '09:00' }] }))
      .toBe('Gary Gas: Gary can do 1) Tue 18 Jan 11am–1pm or 2) Tue 28 Dec 9–11am. Reply 1 or 2, or CALL and Gary will ring you.');
    expect(choicesText({ business: 'Gary Gas', first: 'Gary', choices: [{ date: '2028-01-18', time: '11:00' }] }))
      .toBe('Gary Gas: Gary can do 1) Tue 18 Jan 11am–1pm. Reply 1, or CALL and Gary will ring you.');
    expect(choicesText({ business: 'Gary Gas', first: 'Gary', choices: [] })).toBe('Gary Gas: Gary will ring you to sort a day.');
  });

  it('spots OTHER and the choice number', () => {
    expect(isOther('other please')).toBe(true);
    expect(isOther('Change')).toBe(true);
    expect(isOther('OTHER.')).toBe(true);
    expect(isOther('otherwise yes')).toBe(false);
    expect(choiceNumber('2')).toBe(2);
    expect(choiceNumber('1.')).toBe(1);
    expect(choiceNumber('option 1')).toBe(1);
    expect(choiceNumber('12 Elm Rd')).toBeNull();
    expect(choiceNumber('3')).toBeNull();
  });
});
