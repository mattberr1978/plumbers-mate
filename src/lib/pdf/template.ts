import type { BusinessDetails } from '@/domain/business';
import { DOCUMENT_TYPES, type DocumentType } from '@/domain/documents';
import { Pdf } from './engine';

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
  /** Gary's logo (PNG or JPG, max 1 MB), printed top right. */
  logo?: Uint8Array | null;
  signatures?: { label: string; name?: string; strokes: [number, number][][] }[];
}

const M = 48; // page margin
const INK = '#111111';
const SOFT = '#444444';
const BAND = '#eef1f5';

const dateFmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });

/** One shared, print-friendly A4 template: the engineer's details in the header, the document below. */
export async function renderDocumentPdf(biz: BusinessDetails, doc: PdfDocument): Promise<Uint8Array> {
  const label = doc.title ?? DOCUMENT_TYPES[doc.type as DocumentType]?.label ?? doc.type;
  const pdf = new Pdf({ title: `${label} ${doc.number}`, author: biz.tradingName, margin: M });
  const W = pdf.contentWidth;
  const bottom = pdf.height - M - 30;
  let y = M;
  const need = (h: number) => { if (y + h > bottom) { pdf.newPage(); y = M; } };

  // Header: who is issuing this (logo top right).
  const hasLogo = pdf.logo(doc.logo ?? (biz.logo ? Uint8Array.from(Buffer.from(biz.logo, 'base64')) : null), { right: M + W, y: M, w: 120, h: 60 });
  const headW = hasLogo ? W - 140 : W;
  y = pdf.text(biz.companyName || biz.tradingName, M, y, { size: 18, font: 'bold', width: headW }) + 2;
  const head = [
    biz.companyName ? `Trading as ${biz.tradingName}` : '',
    biz.address,
    [biz.phone, biz.email].filter(Boolean).join('  ·  '),
    `Gas Safe registration no. ${biz.gasSafeNumber}`,
    biz.companyNumber ? `Company no. ${biz.companyNumber}` : '',
    biz.vatRegistered && biz.vatNumber ? `VAT no. ${biz.vatNumber}` : '',
  ].filter(Boolean);
  for (const l of head) y = pdf.text(l, M, y, { size: 9.5, color: SOFT, width: headW }) + 2;
  y = Math.max(y, hasLogo ? M + 64 : y) + 4;
  pdf.line(M, y, M + W, y, '#333333', 1.2);
  y += 16;

  // Title and number.
  pdf.text(label, M, y, { size: 20, font: 'bold', width: W - 160 });
  pdf.text(doc.number, M + W - 150, y + 4, { size: 14, font: 'bold', width: 150, align: 'right' });
  y += 30;
  pdf.text(`Date: ${dateFmt(doc.createdAt)}`, M, y, { size: 10 });
  if (doc.status === 'void') pdf.text('CANCELLED – DO NOT USE', M + W - 220, y, { size: 10, font: 'bold', color: '#b00020', width: 220, align: 'right' });
  y += 24;

  const section = (heading: string, items: [string, string][]) => {
    need(60);
    pdf.rect(M, y, W, 18, { fill: BAND });
    pdf.text(heading, M + 6, y + 4, { size: 10.5, font: 'bold', width: W - 12 });
    y += 26;
    for (const [k, v] of items) {
      const h = Math.max(pdf.textHeight(v, W - 156, 10), pdf.textHeight(k, 138, 10, 'bold'));
      need(h + 4);
      pdf.text(k, M + 6, y, { size: 10, font: 'bold', color: SOFT, width: 138 });
      pdf.text(v, M + 150, y, { size: 10, color: INK, width: W - 156 });
      y += h + 4;
    }
    y += 10;
  };
  section('Customer', [['Name', doc.customerName], ...(doc.propertyAddress ? [['Property', doc.propertyAddress] as [string, string]] : [])]);
  for (const s of doc.sections ?? []) section(s.heading, s.rows);

  if (doc.signatures?.length) {
    need(110);
    pdf.rect(M, y, W, 18, { fill: BAND });
    pdf.text('Signatures', M + 6, y + 4, { size: 10.5, font: 'bold', width: W - 12 });
    y += 26;
    const colW = W / doc.signatures.length;
    doc.signatures.forEach((s, i) => {
      const x0 = M + i * colW + 6, bw = colW - 24, bh = 60;
      for (const st of s.strokes) pdf.stroke(st.map(([px, py]) => [x0 + px * bw, y + py * bh] as [number, number]));
      pdf.line(x0, y + bh + 4, x0 + bw, y + bh + 4, '#666666');
      pdf.text(s.name ? `${s.label}: ${s.name}` : s.label, x0, y + bh + 8, { size: 9, color: SOFT, width: bw });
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
  pdf.eachPage((i, count) => {
    const fy = pdf.height - M;
    pdf.line(M, fy - 6, M + W, fy - 6, '#aaaaaa', 0.6);
    pdf.text(`${biz.engineerName} · Gas Safe ${biz.gasSafeNumber}${biz.licenceNumber ? ` · Licence ${biz.licenceNumber}` : ''}`, M, fy, { size: 8.5, color: '#555555', width: W - 80 });
    pdf.text(`Page ${i + 1} of ${count}`, M + W - 80, fy, { size: 8.5, color: '#555555', width: 80, align: 'right' });
  });
  return pdf.finish();
}
