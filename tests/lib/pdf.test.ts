import { describe, it, expect } from 'vitest';
import { demoBusinessDetails } from '@/domain/business';
import { renderDocumentPdf } from '@/lib/pdf/template';
import { wrap } from '@/lib/pdf/writer';

const text = (b: Uint8Array) => Buffer.from(b).toString('latin1');
const base = { type: 'sample', number: 'DOC-0001', createdAt: new Date('2026-12-02T10:00:00Z'), status: 'draft' as const, customerName: 'Sam Example', propertyAddress: null };

describe('pdf', () => {
  it('wraps long text inside the width', () => {
    const lines = wrap('word '.repeat(60), 10, 200);
    expect(lines.length).toBeGreaterThan(3);
  });
  it('writes a valid single-page A4 file with £ and brackets safely encoded', () => {
    const out = text(renderDocumentPdf(demoBusinessDetails(), { ...base, sections: [{ heading: 'Cost', rows: [['Total', '£85 (cash) – paid']] }] }));
    expect(out).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(out).toContain('/Count 1');
    expect(out).toContain('\\(cash\\)');
    expect(out).toContain('\xa3'); // £ in WinAnsi
    expect(out).toContain('Page 1 of 1');
  });
  it('moves on to a second page when there is a lot', () => {
    const rows = Array.from({ length: 40 }, (_, i): [string, string] => [`Row ${i}`, 'some detail']);
    const out = text(renderDocumentPdf(demoBusinessDetails(), { ...base, sections: [{ heading: 'Many', rows }] }));
    expect(out).toContain('/Count 2');
    expect(out).toContain('Page 2 of 2');
  });
  it('marks a cancelled document', () => {
    expect(text(renderDocumentPdf(demoBusinessDetails(), { ...base, status: 'void' }))).toContain('CANCELLED');
  });
});
