import { describe, it, expect } from 'vitest';
import { demoBusinessDetails } from '@/domain/business';
import { renderDocumentPdf } from '@/lib/pdf/template';
import { Pdf, isLogoImage } from '@/lib/pdf/engine';
import { readPdf } from './pdf-helpers';

const base = { type: 'sample', number: 'DOC-0001', createdAt: new Date('2026-12-02T10:00:00Z'), status: 'draft' as const, customerName: 'Sam Example', propertyAddress: null };
// A 1×1 transparent PNG.
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));

describe('pdf engine', () => {
  it('opens as one portrait A4 page and prints £, – ’ and CO₂ in the text layer', async () => {
    const out = await renderDocumentPdf(demoBusinessDetails(), { ...base, sections: [{ heading: 'Cost', rows: [['Total', '£85 (cash) – Gary’s CO₂ reading']] }] });
    const r = await readPdf(out);
    expect(r.count).toBe(1);
    expect(r.pages[0].width).toBeCloseTo(595.28, 1);
    expect(r.pages[0].height).toBeCloseTo(841.89, 1);
    expect(r.text).toContain('£85 (cash) – Gary’s CO₂ reading');
    expect(r.text).toContain('Page 1 of 1');
  });
  it('moves on to a second page when there is a lot', async () => {
    const rows = Array.from({ length: 40 }, (_, i): [string, string] => [`Row ${i}`, 'some detail']);
    const r = await readPdf(await renderDocumentPdf(demoBusinessDetails(), { ...base, sections: [{ heading: 'Many', rows }] }));
    expect(r.count).toBe(2);
    expect(r.text).toContain('Page 2 of 2');
  });
  it('marks a cancelled document', async () => {
    expect((await readPdf(await renderDocumentPdf(demoBusinessDetails(), { ...base, status: 'void' }))).text).toContain('CANCELLED');
  });
  it('prints a logo when given a PNG and ignores rubbish', async () => {
    const plain = await renderDocumentPdf(demoBusinessDetails(), base);
    const withLogo = await renderDocumentPdf(demoBusinessDetails(), { ...base, logo: PNG });
    const junk = await renderDocumentPdf(demoBusinessDetails(), { ...base, logo: new Uint8Array([1, 2, 3]) });
    expect(Buffer.from(withLogo).includes('/Subtype /Image')).toBe(true);
    expect(Buffer.from(plain).includes('/Subtype /Image')).toBe(false);
    expect(Buffer.from(junk).includes('/Subtype /Image')).toBe(false);
    expect(isLogoImage(PNG)).toBe(true);
    expect(isLogoImage(new Uint8Array(1_000_001).fill(0xff))).toBe(false);
  });
});

describe('pdf engine – landscape and tables', () => {
  it('makes a landscape A4 page', async () => {
    const pdf = new Pdf({ title: 'Wide', orientation: 'landscape' });
    pdf.text('Hello CO₂', 40, 40);
    const r = await readPdf(await pdf.finish());
    expect(r.count).toBe(1);
    expect(r.pages[0].width).toBeCloseTo(841.89, 1);
    expect(r.pages[0].height).toBeCloseTo(595.28, 1);
  });
  it('draws a table with wrapped cells, taller rows, and repeats the header on a new page', async () => {
    const pdf = new Pdf({ title: 'Table' });
    const cols = [{ header: 'Item', width: 120 }, { header: 'Notes', width: 200 }, { header: 'Amount', width: 100, align: 'right' as const }];
    const longNote = 'a very long note that has to wrap inside the cell '.repeat(4);
    const y1 = pdf.table({ x: 40, y: 40, columns: cols, rows: [['Short', 'one line', '£1.00']] });
    const pdf2 = new Pdf({ title: 'Table' });
    const y2 = pdf2.table({ x: 40, y: 40, columns: cols, rows: [['Short', longNote, '£1.00']] });
    expect(y2 - 40).toBeGreaterThan(y1 - 40 + 30); // the row grew with the text
    const rows = Array.from({ length: 80 }, (_, i) => [`Item ${i}`, 'x', '£2.00']);
    const r = await readPdf(await (async () => { pdf.table({ x: 40, y: y1 + 10, columns: cols, rows, bottom: 780 }); return pdf.finish(); })());
    expect(r.count).toBeGreaterThan(1);
    for (const p of r.pages) expect(p.text).toContain('Amount'); // header repeated
    expect(r.text).toContain('Item 79');
  });
  it('colours header and cells', async () => {
    const pdf = new Pdf({ title: 'Colour' });
    pdf.table({ x: 40, y: 40, columns: [{ header: 'A', width: 100 }], rows: [[{ text: 'red', fill: '#ff0000', color: '#ffffff' }]], headerFill: '#00aa00' });
    const raw = Buffer.from(await pdf.finish()).toString('latin1');
    expect(raw.length).toBeGreaterThan(1000);
  });
});

describe('logo from business details', () => {
  it('prints the saved logo', async () => {
    const biz = { ...demoBusinessDetails(), logo: Buffer.from(PNG).toString('base64') };
    expect(Buffer.from(await renderDocumentPdf(biz, base)).includes('/Subtype /Image')).toBe(true);
  });
});
