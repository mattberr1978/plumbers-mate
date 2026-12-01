import type { BusinessDetails } from '@/domain/business';
import { DOCUMENT_TYPES, type DocumentType } from '@/domain/documents';
import { A4, PdfPage, buildPdf, wrap } from './writer';

/** What the shared template needs to print one document. */
export interface PdfDocument {
  type: string;
  /** Overrides the title (e.g. “Homeowner gas safety record”). */
  title?: string;
  number: string;
  createdAt: Date;
  status: 'draft' | 'sent' | 'paid' | 'void';
  customerName: string;
  propertyAddress: string | null;
  /** Free-form sections: a heading and label/value rows (the certificate and invoice jobs fill these in). */
  sections?: { heading: string; rows: [string, string][] }[];
  /** Show the bank details block (invoices only). */
  showBank?: boolean;
  /** Hand-drawn signatures (strokes on a 0–1 grid), printed at the end with a label. */
  signatures?: { label: string; name?: string; strokes: [number, number][][] }[];
}

const M = 48; // page margin
const W = A4.w - M * 2;
const NAVY = 0.1;

const dateFmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });

/** One shared, print-friendly A4 template: the engineer's details in the header, the document below. */
export function renderDocumentPdf(biz: BusinessDetails, doc: PdfDocument): Uint8Array {
  const pages: PdfPage[] = [new PdfPage()];
  let pg = pages[0];
  let y = M;
  const need = (h: number) => { if (y + h > A4.h - M - 30) { pg = new PdfPage(); pages.push(pg); y = M; } };

  // Header: who is issuing this.
  pg.text(M, y + 16, biz.companyName || biz.tradingName, 18, 'F2', NAVY);
  y += 24;
  const head = [
    biz.companyName ? `Trading as ${biz.tradingName}` : '',
    biz.address,
    [biz.phone, biz.email].filter(Boolean).join('  ·  '),
    `Gas Safe registration no. ${biz.gasSafeNumber}`,
    biz.companyNumber ? `Company no. ${biz.companyNumber}` : '',
    biz.vatRegistered && biz.vatNumber ? `VAT no. ${biz.vatNumber}` : '',
  ].filter(Boolean);
  for (const l of head) for (const w of wrap(l, 9.5, W)) { pg.text(M, y + 9, w, 9.5, 'F1', 0.25); y += 13; }
  y += 6;
  pg.rule(M, y, M + W, 1.2, 0.2);
  y += 22;

  // Title and number.
  const label = doc.title ?? DOCUMENT_TYPES[doc.type as DocumentType]?.label ?? doc.type;
  pg.text(M, y + 14, label, 20, 'F2');
  pg.text(M + W - 150, y + 14, doc.number, 14, 'F2');
  y += 28;
  pg.text(M, y + 9, `Date: ${dateFmt(doc.createdAt)}`, 10);
  if (doc.status === 'void') pg.text(M + W - 150, y + 9, 'CANCELLED – DO NOT USE', 10, 'F2', 0.3);
  y += 24;

  // Customer.
  const rows: [string, string][] = [['Name', doc.customerName], ...(doc.propertyAddress ? [['Property', doc.propertyAddress] as [string, string]] : [])];
  const section = (heading: string, items: [string, string][]) => {
    need(40);
    pg.rect(M, y, W, 18, 0.93);
    pg.text(M + 6, y + 13, heading, 10.5, 'F2');
    y += 26;
    for (const [k, v] of items) {
      const lines = wrap(v, 10, W - 150);
      need(lines.length * 14 + 4);
      pg.text(M + 6, y + 10, k, 10, 'F2', 0.25);
      lines.forEach((l, i) => pg.text(M + 150, y + 10 + i * 14, l, 10));
      y += lines.length * 14 + 4;
    }
    y += 10;
  };
  section('Customer', rows);
  for (const s of doc.sections ?? []) section(s.heading, s.rows);

  if (doc.signatures?.length) {
    need(110);
    pg.rect(M, y, W, 18, 0.93);
    pg.text(M + 6, y + 13, 'Signatures', 10.5, 'F2');
    y += 26;
    const colW = W / doc.signatures.length;
    doc.signatures.forEach((s, i) => {
      const x0 = M + i * colW + 6, bw = colW - 24, bh = 60;
      for (const st of s.strokes) pg.stroke(st.map(([px, py]) => [x0 + px * bw, y + py * bh] as [number, number]));
      pg.rule(x0, y + bh + 4, x0 + bw, 0.6, 0.4);
      pg.text(x0, y + bh + 16, s.name ? `${s.label}: ${s.name}` : s.label, 9, 'F1', 0.25);
    });
    y += 90;
  }

  if (doc.showBank && (biz.bankName || biz.sortCode || biz.accountNumber)) {
    section('How to pay (bank transfer)', [
      ['Bank', biz.bankName], ['Account name', biz.companyName || biz.tradingName], ['Sort code', biz.sortCode], ['Account number', biz.accountNumber],
      ['Payment terms', `${biz.paymentTermsDays} days`],
    ].filter(([, v]) => v) as [string, string][]);
  }

  // Footer on every page.
  pages.forEach((p, i) => {
    p.rule(M, A4.h - M - 14, M + W, 0.6, 0.7);
    p.text(M, A4.h - M, `${biz.engineerName} · Gas Safe ${biz.gasSafeNumber}${biz.licenceNumber ? ` · Licence ${biz.licenceNumber}` : ''}`, 8.5, 'F1', 0.35);
    p.text(M + W - 40, A4.h - M, `Page ${i + 1} of ${pages.length}`, 8.5, 'F1', 0.35);
  });
  return buildPdf(pages, { title: `${label} ${doc.number}`, author: biz.tradingName });
}
