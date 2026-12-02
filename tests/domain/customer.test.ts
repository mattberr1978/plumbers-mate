import { describe, it, expect } from 'vitest';
import { CUSTOMER_KINDS, addressParts, displayName, formatAddress, formatPhone, splitName, telHref, usesCompanyName } from '@/domain/customer';

describe('names', () => {
  it('splits the name heard on a call into first name and surname', () => {
    expect(splitName('Sam Example')).toEqual({ firstName: 'Sam', surname: 'Example' });
    expect(splitName('  Mary Ann   Smith ')).toEqual({ firstName: 'Mary Ann', surname: 'Smith' });
    expect(splitName('Sam')).toEqual({ firstName: 'Sam', surname: '' });
    expect(splitName(null)).toEqual({ firstName: '', surname: '' });
  });
  it('shows a person by first name and surname, an agent or contractor by company name', () => {
    expect(displayName({ kind: 'homeowner', firstName: 'Sam', surname: 'Example', companyName: '' })).toBe('Sam Example');
    expect(displayName({ kind: 'landlord', firstName: 'Lena', surname: '', companyName: 'Ignored Ltd' })).toBe('Lena');
    expect(displayName({ kind: 'agent', firstName: '', surname: '', companyName: 'Demo Lettings' })).toBe('Demo Lettings');
    expect(displayName({ kind: 'contractor', firstName: 'Tom', surname: 'Brown', companyName: '' })).toBe('Tom Brown');
  });
  it('has the four kinds of customer, and only agents and contractors use a company name', () => {
    expect(CUSTOMER_KINDS.map(([k]) => k)).toEqual(['homeowner', 'landlord', 'agent', 'contractor']);
    expect(['homeowner', 'landlord', 'agent', 'contractor'].map((k) => usesCompanyName(k as never))).toEqual([false, false, true, true]);
  });
});

describe('addresses', () => {
  it('prints the boxes in order, skipping blanks', () => {
    expect(formatAddress({ line1: '4 Elm Road', line2: 'Flat A', town: 'London', postcode: 'SE12 9XX' })).toBe('4 Elm Road, Flat A, London, SE12 9XX');
    expect(formatAddress({ line1: '4 Elm Road', line2: ' ', town: null, postcode: 'SE12 9XX' })).toBe('4 Elm Road, SE12 9XX');
    expect(formatAddress({})).toBe('');
  });
  it('reads the boxes from a form, with a prefix', () => {
    const f = new FormData();
    f.set('prop_line1', ' 4 Elm Road '); f.set('prop_line2', ''); f.set('prop_town', 'London'); f.set('prop_postcode', 'se12 9xx');
    expect(addressParts(f, 'prop_')).toEqual({ line1: '4 Elm Road', line2: '', town: 'London', postcode: 'se12 9xx' });
  });
});

describe('phone numbers', () => {
  it('shows UK numbers the way people write them', () => {
    expect(formatPhone('+447700900321')).toBe('07700 900321');
    expect(formatPhone('07700900321')).toBe('07700 900321');
    expect(formatPhone('+442079460000')).toBe('020 7946 0000');
    expect(formatPhone('+441134960000')).toBe('0113 496 0000');
    expect(formatPhone('+441632960000')).toBe('01632 960000');
    expect(formatPhone('+15551234567')).toBe('+15551234567');
    expect(formatPhone(null)).toBe('');
  });
  it('makes a tap-to-call link', () => {
    expect(telHref('+447700900321')).toBe('tel:+447700900321');
    expect(telHref('07700 900321')).toBe('tel:+447700900321');
  });
});
