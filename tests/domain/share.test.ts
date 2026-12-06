import { describe, it, expect } from 'vitest';
import { shareText, shareFileName, mailtoLink } from '@/domain/share';
import { FEATURES } from '@/domain/features';

const bank = { accountName: 'Gary Gas Heating Ltd', sortCode: '00-00-00', accountNumber: '00000000' };

describe('share wording', () => {
  it('invoice: title, amount, due date, bank details and sign-off', () => {
    const m = shareText({ type: 'invoice', number: 'INV-0042', tradingName: 'Gary Gas', firstName: 'Gary', totalPence: 8500, dueDate: '2026-12-18', bank });
    expect(m.title).toBe('Invoice INV-0042 from Gary Gas');
    expect(m.text).toContain('Invoice INV-0042 from Gary Gas – £85.00, please pay by 18 Dec 2026');
    expect(m.text).toContain('Sort code 00-00-00');
    expect(m.text).toContain('Account number 00000000');
    expect(m.text.trim().endsWith('Thanks, Gary')).toBe(true);
  });
  it('invoice without bank details leaves the bank lines out', () => {
    const m = shareText({ type: 'invoice', number: 'INV-0001', tradingName: 'Gary Gas', firstName: 'Gary', totalPence: 100, dueDate: '2026-12-18', bank: null });
    expect(m.text).not.toContain('Sort code');
  });
  it('gas safety record says when the next check is due', () => {
    const m = shareText({ type: 'gas_safety_record', number: 'GSR-0001', tradingName: 'Gary Gas', firstName: 'Gary', address: '4 Elm Road', nextDue: '2027-12-04' });
    expect(m.text).toContain('Your gas safety record for 4 Elm Road – next check due by 4 Dec 2027.');
  });
  it('record with no due date, service record and warning notice', () => {
    expect(shareText({ type: 'gas_safety_record', number: 'G', tradingName: 'G', firstName: 'Gary', address: '4 Elm Road', nextDue: null }).text).toContain('Your gas safety record for 4 Elm Road.');
    expect(shareText({ type: 'service_record', number: 'S', tradingName: 'G', firstName: 'Gary', address: '4 Elm Road', nextDue: null }).text).toContain('Your boiler service record for 4 Elm Road.');
    expect(shareText({ type: 'warning_notice', number: 'W', tradingName: 'G', firstName: 'Gary', address: '4 Elm Road' }).text).toContain('Your gas warning notice for 4 Elm Road.');
  });
  it('file name is number plus business', () => {
    expect(shareFileName('INV-0042', 'Gary Gas')).toBe('INV-0042 Gary Gas.pdf');
    expect(shareFileName('INV/1', 'Gary: Gas')).toBe('INV-1 Gary- Gas.pdf');
  });
  it('mailto link has the subject, message with the private link, and the customer email', () => {
    const l = mailtoLink('sam@example.com', 'Invoice INV-0042 from Gary Gas', 'Hello', 'https://x.test/d/abc');
    expect(l.startsWith('mailto:sam%40example.com?') || l.startsWith('mailto:sam@example.com?')).toBe(true);
    expect(decodeURIComponent(l)).toContain('subject=Invoice INV-0042 from Gary Gas');
    expect(decodeURIComponent(l)).toContain('https://x.test/d/abc');
    expect(mailtoLink(null, 's', 'b', 'u').startsWith('mailto:?')).toBe(true);
  });
  it('flag is on in the demo, off live', () => {
    expect(FEATURES.shareDocs).toMatchObject({ demo: true, live: false });
  });
});
