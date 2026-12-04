import { describe, it, expect } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { demoBusinessDetails } from '@/domain/business';
import { renderInvoicePdf, type InvoicePdf } from '@/lib/pdf/invoice';
import { renderDocumentPdf } from '@/lib/pdf/template';
import { readPdf } from './pdf-helpers';

const base: InvoicePdf = {
  number: 'INV-0042',
  issueDate: new Date('2026-11-26T10:00:00Z'),
  dueDate: '2026-12-10',
  status: 'sent',
  billToName: 'Acme Lettings Ltd',
  billToAddress: '10 Office Park, London SE1 1AA',
  jobAddress: null,
  lines: [{ description: 'Boiler service', quantity: 1, unitPence: 8500 }, { description: 'Parts', quantity: 2, unitPence: 1250 }],
  vat: false,
};
const biz = demoBusinessDetails();

/** Each text item with its y position (from the top of the page), so we can tell lines apart. */
async function items(bytes: Uint8Array) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0 }).promise;
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  return content.items.flatMap((it) => ('str' in it && it.str.trim() ? [{ str: it.str, y: Math.round(it.transform[5]) }] : []));
}

describe('invoice PDF (I3)', () => {
  it('is one portrait A4 page with the header, INVOICE, bill to, number, dates, lines and total', async () => {
    const r = await readPdf(await renderInvoicePdf(biz, base));
    expect(r.count).toBe(1);
    expect(r.pages[0].width).toBeCloseTo(595.28, 1);
    for (const s of ['Gary Gas Heating Ltd', '1 Demo Street', '020 7946 0000', 'INVOICE', 'Bill to', 'Acme Lettings Ltd', '10 Office Park', 'Invoice no.', 'INV-0042', 'Issue date', '26 November 2026', 'Due date', '10 December 2026',
      'Description', 'Qty', 'Unit price', 'Amount', 'Boiler service', '£85.00', '£12.50', '£25.00', 'Subtotal', 'Total', '£110.00']) expect(r.text).toContain(s);
  });
  it('fits up to 15 lines on one page', async () => {
    const lines = Array.from({ length: 15 }, (_, i) => ({ description: `Item number ${i + 1} – supply and fit`, quantity: 1, unitPence: 1000 }));
    const r = await readPdf(await renderInvoicePdf(biz, { ...base, lines }));
    expect(r.count).toBe(1);
    expect(r.text).toContain('Item number 15');
    expect(r.text).toContain('£150.00');
  });
  it('carries on to a second page (header repeated) when there are lots of lines', async () => {
    const lines = Array.from({ length: 40 }, (_, i) => ({ description: `Item ${i + 1}`, quantity: 1, unitPence: 1000 }));
    const r = await readPdf(await renderInvoicePdf(biz, { ...base, lines }));
    expect(r.count).toBe(2);
    expect(r.pages[1].text).toContain('Description');
    expect(r.pages[1].text).toContain('£400.00');
  });
  it('wraps a long description onto several lines', async () => {
    const description = 'Job ref ACME-7781 – installation of new combination boiler and associated works including flue, filter, flush and controls, completed 26/11/26';
    const its = await items(await renderInvoicePdf(biz, { ...base, lines: [{ description, quantity: 1, unitPence: 250000 }] }));
    const first = its.find((i) => i.str.includes('Job ref ACME-7781'));
    const last = its.find((i) => i.str.includes('completed 26/11/26'));
    expect(first && last).toBeTruthy();
    expect(first!.y).not.toBe(last!.y);
  });
  it('shows the job address only when it differs from who pays', async () => {
    const same = await readPdf(await renderInvoicePdf(biz, base));
    expect(same.text).not.toContain('Job address');
    const diff = await readPdf(await renderInvoicePdf(biz, { ...base, jobAddress: 'Flat 2, 9 Elm Road, Lee SE12 9XX' }));
    expect(diff.text).toContain('Job address');
    expect(diff.text).toContain('Flat 2, 9 Elm Road');
  });
  it('shows a VAT row and VAT number only when VAT registered', async () => {
    const no = await readPdf(await renderInvoicePdf(biz, base));
    expect(no.text).not.toContain('VAT');
    const yes = await readPdf(await renderInvoicePdf({ ...biz, vatRegistered: true, vatNumber: 'GB000000000' }, { ...base, vat: true }));
    expect(yes.text).toContain('VAT (20%)');
    expect(yes.text).toContain('£22.00');
    expect(yes.text).toContain('£132.00');
    expect(yes.text).toContain('GB000000000');
  });
  it('has the payment terms and bank details panel', async () => {
    const r = await readPdf(await renderInvoicePdf({ ...biz, accountName: 'G Gas Heating' }, base));
    for (const s of ['Payment terms', 'This invoice is due to be paid within 14 days.', 'Bank name', 'Demo Bank (not real)', 'Account name', 'G Gas Heating', 'Account number', 'Sort code', '00-00-00']) expect(r.text).toContain(s);
  });
  it('falls back to the company name for the account name', async () => {
    expect((await readPdf(await renderInvoicePdf(biz, base))).text).toContain('Gary Gas Heating Ltd');
  });
  it('stamps paid and cancelled invoices', async () => {
    const paid = await readPdf(await renderInvoicePdf(biz, { ...base, status: 'paid', paidAt: '2026-12-03' }));
    expect(paid.text).toContain('PAID 3 December 2026');
    expect(paid.text).not.toContain('Sort code');
    const cancelled = await readPdf(await renderInvoicePdf(biz, { ...base, status: 'void' }));
    expect(cancelled.text).toContain('CANCELLED');
  });
  it('bank details are only on invoices, never on other documents', async () => {
    const cert = await readPdf(await renderDocumentPdf(biz, { type: 'gas_safety_record', number: 'GSR-0001', createdAt: base.issueDate, status: 'sent', customerName: 'Lena', propertyAddress: '4 Elm Rd' }));
    expect(cert.text).not.toContain('Sort code');
    expect(cert.text).not.toContain('Account number');
  });
});
