import type { BusinessDetails } from '@/domain/business';
import { formatMoney, longDate } from '@/domain/invoices';
import { inPeriod, periodMonths, summarise, type ExportRow, type Period } from '@/domain/accountant';
import { Pdf } from './engine';

const M = 40;
const INK = '#14213d';
const SOFT = '#5f6673';
const PANEL = '#f1f2f4';
const GREEN = '#166534';
const RED = '#991b1b';

/** X1: a one-page A4 summary for the accountant – who, which period, invoiced / paid / unpaid, and month by month for longer periods. */
export async function renderAccountantPdf(biz: BusinessDetails, period: Period, rows: ExportRow[], madeOn: string): Promise<Uint8Array> {
  const name = biz.companyName || biz.tradingName;
  const pdf = new Pdf({ title: `Invoices ${period.label}`, author: name, margin: M });
  const W = pdf.contentWidth;
  let y = M;

  y = pdf.text(name, M, y, { size: 16, font: 'bold', color: INK, width: W }) + 2;
  const head = [biz.companyName ? `Trading as ${biz.tradingName}` : '', biz.address, biz.vatRegistered && biz.vatNumber ? `VAT ${biz.vatNumber}` : ''].filter(Boolean);
  for (const l of head) y = pdf.text(l, M, y, { size: 9.5, color: SOFT, width: W }) + 1;
  y += 12;
  pdf.line(M, y, M + W, y, INK, 1.2);
  y += 14;
  y = pdf.text(`Invoices – ${period.label}`, M, y, { size: 20, font: 'bold', color: INK, width: W }) + 2;
  y = pdf.text(`${longDate(period.from)} to ${longDate(period.to)} · by invoice date · made ${longDate(madeOn)}`, M, y, { size: 10, color: SOFT, width: W }) + 16;

  const t = summarise(rows);
  if (t.count === 0) {
    y = pdf.text('No invoices in this period.', M, y, { size: 12, width: W }) + 12;
  } else {
    // Three totals side by side in a grey panel.
    const boxes: [string, number, string][] = [['Invoiced', t.invoicedPence, INK], ['Paid', t.paidPence, GREEN], ['Unpaid', t.unpaidPence, t.unpaidPence ? RED : INK]];
    const bw = W / 3;
    pdf.rect(M, y, W, 66, { fill: PANEL, radius: 8 });
    boxes.forEach(([label, pence, color], i) => {
      pdf.text(label, M + i * bw + 14, y + 12, { size: 10, font: 'bold', color: SOFT, width: bw - 28 });
      pdf.text(formatMoney(pence), M + i * bw + 14, y + 28, { size: 18, font: 'bold', color, width: bw - 28 });
    });
    y += 66 + 8;
    y = pdf.text(`${t.count} invoice${t.count === 1 ? '' : 's'}. Drafts and cancelled invoices are left out. Amounts include VAT where charged.`, M, y, { size: 9.5, color: SOFT, width: W }) + 16;

    const months = periodMonths(period);
    if (months.length > 1) {
      y = pdf.text('Month by month', M, y, { size: 12, font: 'bold', color: INK, width: W }) + 6;
      y = pdf.table({
        x: M, y,
        columns: [{ header: 'Month', width: W - 3 * 100 - 60 }, { header: 'Invoices', width: 60, align: 'right' }, { header: 'Invoiced', width: 100, align: 'right' }, { header: 'Paid', width: 100, align: 'right' }, { header: 'Unpaid', width: 100, align: 'right' }],
        rows: months.map((mo) => {
          const s = summarise(rows.filter((r) => inPeriod(r.date, mo)));
          return [mo.label, String(s.count), formatMoney(s.invoicedPence), formatMoney(s.paidPence), formatMoney(s.unpaidPence)];
        }),
        size: 9.5, headerFill: INK, headerColor: '#ffffff',
      }) + 12;
    }
  }
  pdf.text('The full list of invoices (number, date, customer, job address, total, paid date, status) is in the spreadsheet sent with this.', M, y, { size: 9.5, color: SOFT, width: W });

  pdf.eachPage((i, count) => {
    const fy = pdf.height - M;
    pdf.line(M, fy - 6, M + W, fy - 6, '#aaaaaa', 0.6);
    const bits = [name, biz.companyNumber ? `Company no. ${biz.companyNumber}` : ''].filter(Boolean);
    pdf.text(bits.join(' · '), M, fy, { size: 8.5, color: '#555555', width: W - 80 });
    pdf.text(`Page ${i + 1} of ${count}`, M + W - 80, fy, { size: 8.5, color: '#555555', width: 80, align: 'right' });
  });
  return pdf.finish();
}
