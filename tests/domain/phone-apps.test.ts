import { describe, it, expect } from 'vitest';
import { callLink, smsLink, whatsAppLink, emailLink, directionsLink, vCard, trimForLink } from '@/domain/phone-apps';

describe('phone app links', () => {
  it('whatsapp: digits only, encoded text', () => {
    expect(whatsAppLink('07700 900123', 'Hi Sam – £85.00 & thanks\nGary')).toBe('https://wa.me/447700900123?text=Hi%20Sam%20%E2%80%93%20%C2%A385.00%20%26%20thanks%0AGary');
  });
  it('sms and call use +44 whatever the format', () => {
    for (const n of ['07700 900123', '+44 7700 900123', '0044 7700 900123']) {
      expect(smsLink(n, 'Hi')).toBe('sms:+447700900123?&body=Hi');
      expect(callLink(n)).toBe('tel:+447700900123');
      expect(whatsAppLink(n, 'Hi')).toBe('https://wa.me/447700900123?text=Hi');
    }
  });
  it('landline gets no whatsapp or sms but can be called', () => {
    expect(whatsAppLink('020 7946 0000', 'Hi')).toBeNull();
    expect(smsLink('020 7946 0000', 'Hi')).toBeNull();
    expect(callLink('020 7946 0000')).toBe('tel:+442079460000');
  });
  it('email needs an address', () => {
    expect(emailLink('', 's', 'b')).toBeNull();
    expect(emailLink('a@b.co', 'Your quote', 'Hi\nthere')).toBe('mailto:a@b.co?subject=Your%20quote&body=Hi%0Athere');
  });
  it('directions', () => {
    expect(directionsLink('4 Elm Road, SE12 9XX')).toBe('https://www.google.com/maps/dir/?api=1&destination=4%20Elm%20Road%2C%20SE12%209XX');
  });
  it('vcard', () => {
    const v = vCard({ name: 'Sam Smith', phone: '07700900123', email: null, address: '4 Elm Road, SE12 9XX' });
    expect(v).toContain('BEGIN:VCARD');
    expect(v).toContain('VERSION:3.0');
    expect(v).toContain('FN:Sam Smith');
    expect(v).toContain('TEL;TYPE=CELL:+447700900123');
    expect(v).toContain('NOTE:Plumbers Mate customer');
    expect(v).toContain('END:VCARD');
  });
  it('trims long text at a word', () => {
    const long = 'word '.repeat(400);
    const t = trimForLink(long, 100);
    expect(t.length).toBeLessThanOrEqual(101);
    expect(t.endsWith('…')).toBe(true);
    expect(trimForLink('short')).toBe('short');
  });
});
