import type { BusinessDetails } from '@/domain/business';
import { formatMoney, invoiceTotals, lineTotal, longDate, type InvoiceLine } from '@/domain/invoices';
import { Pdf } from './engine';

/** What the invoice template needs (I3). */
export interface InvoicePdf {
  number: string;
  issueDate: Date;
  /** YYYY-MM-DD */
  dueDate: string;
  status: 'draft' | 'sent' | 'paid' | 'void';
  /** YYYY-MM-DD, when paid. */
  paidAt?: string;
  billToName: string;
  billToAddress: string | null;
  /** Only when the work was done somewhere other than the bill-to address. */
  jobAddress: string | null;
  lines: InvoiceLine[];
  vat: boolean;
  logo?: Uint8Array | null;
}

const M = 40;
const INK = '#14213d';
const SOFT = '#5f6673';
const PANEL = '#f1f2f4';
const RED = '#991b1b';
const GREEN = '#166534';

const london = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
const qty = (n: number) => String(Math.round(n * 100) / 100);

/** A clean one-page A4 invoice: business header and INVOICE, bill to / job address / number and dates, lines, totals, payment panel. */
export async function renderInvoicePdf(biz: BusinessDetails, inv: InvoicePdf): Promise<Uint8Array> {
  const pdf = new Pdf({ title: `Invoice ${inv.number}`, author: biz.tradingName, margin: M });
  const W = pdf.contentWidth;
  const bottom = pdf.height - M - 24;
  let y = M;
  const need = (h: number) => { if (y + h > bottom) { pdf.newPage(); y = M; } };

  // Header: logo and business on the left, big INVOICE on the right.
  const leftW = W - 200;
  if (pdf.logo(inv.logo ?? (biz.logo ? Uint8Array.from(Buffer.from(biz.logo, 'base64')) : null), { right: M + 140, y, w: 140, h: 56 })) y += 64;
  y = pdf.text(biz.companyName || biz.tradingName, M, y, { size: 16, font: 'bold', color: INK, width: leftW }) + 2;
  const head = [biz.companyName ? `Trading as ${biz.tradingName}` : '', biz.address, biz.phone, biz.email].filter(Boolean);
  for (const l of head) y = pdf.text(l, M, y, { size: 9.5, color: SOFT, width: leftW }) + 1;
  pdf.text('INVOICE', M + W - 200, M, { size: 30, font: 'bold', color: INK, width: 200, align: 'right' });
  y = Math.max(y, M + 44) + 14;
  pdf.line(M, y, M + W, y, INK, 1.2);
  y += 14;

  // Three columns: Bill to · Job address (only if different) · Invoice no. and dates.
  const metaW = 170;
  const blocks: [string, string][] = [['Bill to', [inv.billToName, inv.billToAddress].filter(Boolean).join('\n')]];
  if (inv.jobAddress) blocks.push(['Job address', inv.jobAddress]);
  const colW = (W - metaW - 16) / blocks.length;
  let colBottom = y;
  blocks.forEach(([h, v], i) => {
    const x = M + i * colW;
    const yy = pdf.text(h, x, y, { size: 9, font: 'bold', color: SOFT, width: colW - 12 }) + 3;
    colBottom = Math.max(colBottom, pdf.text(v, x, yy, { size: 10.5, width: colW - 12 }));
  });
  const meta: [string, string][] = [['Invoice no.', inv.number], ['Issue date', longDate(london(inv.issueDate))], ['Due date', longDate(inv.dueDate)]];
  let my = y;
  for (const [k, v] of meta) {
    pdf.text(k, M + W - metaW, my, { size: 9, font: 'bold', color: SOFT, width: 70 });
    my = pdf.text(v, M + W - metaW + 72, my, { size: 10, font: k === 'Invoice no.' ? 'bold' : 'regular', width: metaW - 72, align: 'right' }) + 5;
  }
  y = Math.max(colBottom, my) + 18;

  // Lines.
  const cols = [
    { header: 'Description', width: W - 50 - 85 - 90 },
    { header: 'Qty', width: 50, align: 'right' as const },
    { header: 'Unit price', width: 85, align: 'right' as const },
    { header: 'Amount', width: 90, align: 'right' as const },
  ];
  y = pdf.table({
    x: M, y, columns: cols, size: 9.5, padding: 6, headerFill: INK, borderColor: '#d5d9df', bottom,
    rows: inv.lines.map((l) => [l.description, qty(l.quantity), formatMoney(l.unitPence), formatMoney(lineTotal(l))]),
  });

  // Totals, right-aligned.
  const t = invoiceTotals(inv.lines, inv.vat);
  const totals: [string, string, boolean][] = [['Subtotal', formatMoney(t.netPence), false]];
  if (inv.vat) totals.push(['VAT (20%)', formatMoney(t.vatPence), false]);
  totals.push(['Total', formatMoney(t.totalPence), true]);
  need(totals.length * 20 + 10);
  y += 8;
  const totalsTop = y;
  const tx = M + W - 220;
  for (const [k, v, big] of totals) {
    if (big) { pdf.line(tx, y - 2, M + W, y - 2, INK, 0.8); y += 4; }
    pdf.text(k, tx, y, { size: big ? 12 : 10, font: big ? 'bold' : 'regular', color: big ? INK : SOFT, width: 120 });
    pdf.text(v, tx + 120, y, { size: big ? 12 : 10, font: big ? 'bold' : 'regular', color: INK, width: 100, align: 'right' });
    y += big ? 22 : 17;
  }

  // Stamp for paid or cancelled invoices, next to the totals.
  const stamp = inv.status === 'paid' ? { text: `PAID ${inv.paidAt ? longDate(inv.paidAt) : ''}`.trim(), color: GREEN } : inv.status === 'void' ? { text: 'CANCELLED', color: RED } : null;
  if (stamp) {
    const sy = totalsTop + 6;
    const d = pdf.doc;
    d.save();
    d.rotate(-8, { origin: [M + 110, sy + 20] });
    pdf.rect(M + 10, sy, 210, 40, { stroke: stamp.color, lineWidth: 2.5, radius: 6 });
    pdf.text(stamp.text, M + 10, sy + 12, { size: 15, font: 'bold', color: stamp.color, width: 210, align: 'center' });
    d.restore();
    y = Math.max(y, totalsTop + 62);
  }
  y += 14;

  // Payment terms and details: a light grey, rounded panel.
  const hasBank = inv.status !== 'paid' && !!(biz.bankName || biz.accountNumber || biz.sortCode);
  const rows: [string, string][] = !hasBank ? [] : ([
    ['Bank name', biz.bankName], ['Account name', biz.accountName || biz.companyName || biz.tradingName],
    ['Account number', biz.accountNumber], ['Sort code', biz.sortCode],
  ] as [string, string][]).filter(([, v]) => v);
  if (biz.vatRegistered && biz.vatNumber) rows.push(['VAT number', biz.vatNumber]);
  const terms = inv.status === 'paid'
    ? `Paid in full${inv.paidAt ? ` on ${longDate(inv.paidAt)}` : ''}. Thank you.`
    : `This invoice is due to be paid within ${Math.max(0, days(london(inv.issueDate), inv.dueDate))} days.`;
  const panelH = 16 + 18 + pdf.textHeight(terms, W - 28, 10) + 8 + rows.length * 16 + 10;
  need(panelH);
  pdf.rect(M, y, W, panelH, { fill: PANEL, radius: 8 });
  let py = pdf.text('Payment terms & details', M + 14, y + 14, { size: 11, font: 'bold', color: INK, width: W - 28 }) + 6;
  py = pdf.text(terms, M + 14, py, { size: 10, width: W - 28 }) + 8;
  for (const [k, v] of rows) {
    pdf.text(k, M + 14, py, { size: 9.5, font: 'bold', color: SOFT, width: 120 });
    pdf.text(v, M + 140, py, { size: 9.5, width: W - 154 });
    py += 16;
  }

  // Footer on every page.
  pdf.eachPage((i, count) => {
    const fy = pdf.height - M;
    pdf.line(M, fy - 6, M + W, fy - 6, '#aaaaaa', 0.6);
    const bits = [biz.companyName || biz.tradingName, biz.gasSafeNumber ? `Gas Safe ${biz.gasSafeNumber}` : '', biz.companyNumber ? `Company no. ${biz.companyNumber}` : ''].filter(Boolean);
    pdf.text(bits.join(' · '), M, fy, { size: 8.5, color: '#555555', width: W - 80 });
    pdf.text(`Page ${i + 1} of ${count}`, M + W - 80, fy, { size: 8.5, color: '#555555', width: 80, align: 'right' });
  });
  return pdf.finish();
}
