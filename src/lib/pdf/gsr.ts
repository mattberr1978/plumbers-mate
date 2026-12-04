/**
 * The gas safety record as landlords and agents expect to see it: one landscape A4 page in the familiar grid –
 * business / landlord / site boxes, appliance and inspection tables, final checks, defects and readings, then the
 * next-due date and both signatures. Plumbers Mate's own colours. Up to 6 appliances a page; more go on to a
 * second page laid out the same way with the tables continued.
 */
import type { BusinessDetails } from '@/domain/business';
import {
  POSITION_LABEL, dueDate, kindOf, longDate, noticeFor, splitPostcode,
  type Appliance, type GasSafetyRecord, type LinkedNotice, type PassFail, type Signature, type YesNo, type YesNoNa,
} from '@/domain/gsr';
import { Pdf, type TableCell, type TableColumn } from './engine';

export interface GsrPdfInput {
  record: GasSafetyRecord;
  /** The record number, e.g. GSR-0007. */
  number: string;
  status: 'draft' | 'sent' | 'paid' | 'void';
  /** The landlord's / homeowner's contact number (the one the record is texted to). */
  customerPhone?: string | null;
  /** Warning notices raised from this record. */
  notices?: LinkedNotice[];
  logo?: Uint8Array | null;
}

/** Plumbers Mate colours (DESIGN.md): navy bands, a soft tint for labels, white for answers. */
const NAVY = '#14213d';
const TINT = '#eef1f6';
const CREAM = '#fbf8f3';
const BORDER = '#9aa3ad';
const INK = '#111111';
const SOFT = '#444444';
export const UNSAFE_RED = '#b00020';

const M = 18; // page margin
const SIZE = 6.6; // table text
const PAD = 2.5;
export const PER_PAGE = 6;

export const TITLES = { landlord: 'Domestic Landlord Gas Safety Record', homeowner: 'Domestic Homeowner Gas Safety Record' } as const;

/** The wording printed at the foot of every page (our own words, not copied from anyone). */
export const FOOTER_TEXT =
  'This record shows the checks required by the Gas Safety (Installation and Use) Regulations 1998 (as amended) on the date shown. ' +
  'Where a result is marked as a visual inspection only, that is all that was done. The lining and inner condition of a flue are not ' +
  'inspected unless recorded above. Anything marked unsafe must not be used until it has been put right by a Gas Safe registered engineer. ' +
  'You can check that this business and engineer are registered at gassaferegister.co.uk or on 0800 408 5500.';

const yn = (v: YesNo | undefined) => (v === 'yes' ? 'Yes' : v === 'no' ? 'No' : '—');
const ynn = (v: YesNoNa | undefined) => (v === 'yes' ? 'Yes' : v === 'no' ? 'No' : v === 'na' ? 'N/A' : '—');
const pf = (v: PassFail) => (v === 'pass' ? 'Pass' : v === 'fail' ? 'Fail' : v === 'na' ? 'N/A' : '—');
const red = (text: string, bad: boolean): TableCell => (bad ? { text, bold: true, color: UNSAFE_RED } : { text });
const dash = (s: string | undefined) => (s && s.trim() ? s.trim() : '—');
const shortDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

/** +447700900123 → 07700 900123 (anything else is printed as typed). */
export function displayPhone(p: string | null | undefined): string {
  if (!p) return '';
  const m = p.replace(/\s+/g, '').match(/^\+44(\d{10})$/);
  if (!m) return p;
  const n = `0${m[1]}`;
  return n.startsWith('02') ? `${n.slice(0, 3)} ${n.slice(3, 7)} ${n.slice(7)}` : `${n.slice(0, 5)} ${n.slice(5)}`;
}

/** The cells of the three appliance tables for one appliance (numbered from 1). Exported so tests can check colours. */
export function applianceCells(a: Appliance, n: number, landlord: boolean, notices: LinkedNotice[]) {
  const notice = noticeFor(a, notices);
  const pressure = [a.pressureMbar && `${a.pressureMbar} mbar`, a.heatInputKw && `${a.heatInputKw} kW`].filter(Boolean).join(' / ') || '—';
  const ratio = a.ratio || a.ratioHigh || '—';
  const num: TableCell = { text: String(n), bold: true, fill: TINT };
  return {
    details: [num, { text: dash(a.location) }, { text: dash(a.type) }, { text: dash(a.make) }, { text: dash(a.model) }, { text: landlord ? yn(a.landlordsAppliance) : 'N/A' }, { text: yn(a.inspected) }, { text: dash(a.flueType) }],
    inspection: [
      num, { text: pressure }, red(yn(a.safetyDeviceCorrect), a.safetyDeviceCorrect === 'no'), red(yn(a.ventilationSatisfactory), a.ventilationSatisfactory === 'no'),
      red(pf(a.flueVisual), a.flueVisual === 'fail'), red(pf(a.flueFlow), a.flueFlow === 'fail'), { text: ratio }, { text: yn(a.serviced) },
      red(a.safeToUse === 'yes' ? 'Yes' : a.safeToUse === 'no' ? 'NO – UNSAFE' : '—', a.safeToUse === 'no'), { text: yn(a.visualOnly) },
    ] as TableCell[],
    defects: [
      num, { text: a.defects.trim() || 'None' }, { text: dash(a.remedial) },
      red(notice ? `Yes – ${notice}` : a.safeToUse === 'no' ? 'No' : 'N/A', !!notice),
      { text: dash(a.co) }, { text: dash(a.co2) }, { text: dash(a.ratio) }, { text: dash(a.coHigh) }, { text: dash(a.co2High) }, { text: dash(a.ratioHigh) },
    ] as TableCell[],
  };
}

/** The final checks on the right-hand side: label, printed answer, and whether it's a bad result. */
export function finalChecks(r: GasSafetyRecord): [string, string, boolean][] {
  const i = r.installation;
  return [
    ['Gas tightness test', pf(i.tightness), i.tightness === 'fail'],
    ['Main protective equipotential bonding', yn(i.bonding), i.bonding === 'no'],
    ['Emergency control accessible', yn(i.emergencyValveAccessible), i.emergencyValveAccessible === 'no'],
    ['Pipework visual inspection satisfactory', yn(i.pipeworkVisualOk), i.pipeworkVisualOk === 'no'],
    ['CO alarm fitted and working', yn(i.coAlarm), i.coAlarm === 'no'],
    ['Smoke / fire alarm fitted and working', ynn(i.smokeAlarm), i.smokeAlarm === 'no'],
  ];
}

export async function renderGsrPdf(biz: BusinessDetails, input: GsrPdfInput): Promise<Uint8Array> {
  const r = input.record;
  const kind = kindOf(r) === 'homeowner' ? 'homeowner' : 'landlord';
  const landlord = kind === 'landlord';
  const notices = input.notices ?? [];
  const title = TITLES[kind];
  const pdf = new Pdf({ title: `${title} ${input.number}`, author: biz.tradingName, orientation: 'landscape', margin: M });
  const W = pdf.contentWidth;
  const logo = input.logo ?? (biz.logo ? Uint8Array.from(Buffer.from(biz.logo, 'base64')) : null);

  // Column widths. The right-hand column holds the final checks and notes.
  const RIGHT_W = 198, GAP = 6;
  const LEFT_W = W - RIGHT_W - GAP;
  const fit = (cols: [string, number][], total: number): TableColumn[] => {
    const fixed = cols.slice(0, -1).reduce((s, [, w]) => s + w, 0);
    return cols.map(([header, w], i) => ({ header, width: i === cols.length - 1 ? total - fixed : w }));
  };
  const detailCols = fit([['#', 16], ['Location', 82], ['Type', 80], ['Manufacturer', 92], ['Model', 92], ['Owned by landlord', 66], ['Inspected?', 54], ['Flue type', 0]], LEFT_W);
  const inspectCols = fit([['#', 16], ['Operating pressure (mbar) or heat input (kW)', 72], ['Safety devices operating correctly?', 64], ['Satisfactory ventilation?', 60], ['Visual condition of flue & termination', 68], ['Flue operation checks', 58], ['Combustion analyser reading (ratio)', 68], ['Serviced?', 46], ['Safe to use?', 66], ['Visual inspection only?', 0]], LEFT_W);
  const defectCols = fit([['#', 16], ['Defects identified', 196], ['Remedial work details', 196], ['Label & warning notice', 88], ['CO (ppm)', 52], ['CO₂ (%)', 50], ['Ratio', 52], ['CO (ppm)', 52], ['CO₂ (%)', 50], ['Ratio', 0]], W);

  const rowH = (cells: TableCell[], cols: TableColumn[], header = false) =>
    Math.max(...cells.map((c, i) => pdf.textHeight(c.text || ' ', cols[i].width - PAD * 2, SIZE, header || c.bold ? 'bold' : 'regular'))) + PAD * 2;
  const tableH = (cols: TableColumn[], rows: TableCell[][]) => rowH(cols.map((c) => ({ text: c.header })), cols, true) + rows.reduce((s, row) => s + rowH(row, cols), 0);
  const table = (x: number, y: number, cols: TableColumn[], rows: TableCell[][]) =>
    pdf.table({ x, y, columns: cols, rows, size: SIZE, padding: PAD, headerFill: NAVY, borderColor: BORDER, bottom: 10_000 });

  /** A box with a coloured header band and tinted label cells; row heights are shared so the three boxes line up. */
  const band = (x: number, y: number, w: number, text: string, h = 12) => {
    pdf.rect(x, y, w, h, { fill: NAVY });
    pdf.text(text, x + 4, y + 2.6, { size: 7, font: 'bold', color: '#ffffff', width: w - 8 });
    return y + h;
  };
  const boxes: { title: string; rows: [string, string][] }[] = (() => {
    const biz1 = splitPostcode(biz.address);
    const land = splitPostcode(landlord ? r.landlordAddress : r.propertyAddress);
    const site = splitPostcode(r.propertyAddress);
    return [
      { title: 'Details of registered business', rows: [['Name', biz.companyName || biz.tradingName], ['Address', biz1.address], ['Postcode', biz1.postcode], ['Contact no.', biz.phone]] },
      { title: landlord ? 'Landlord / agent' : 'Homeowner', rows: [['Name', r.landlordName], ['Address', land.address], ['Postcode', land.postcode], ['Contact no.', displayPhone(input.customerPhone)]] },
      { title: 'Details of site', rows: [[landlord ? 'Occupier / tenant' : 'Occupier', r.tenantName ?? ''], ['Address', site.address], ['Postcode', site.postcode], ['Contact no.', displayPhone(r.tenantPhone)]] },
    ];
  })();
  const BOX_W = (W - GAP * 2) / 3, LABEL_W = 74;
  const boxRowHeights = [0, 1, 2, 3].map((i) => Math.max(...boxes.map((b) => Math.max(pdf.textHeight(b.rows[i][1] || ' ', BOX_W - LABEL_W - PAD * 2, 7), pdf.textHeight(b.rows[i][0], LABEL_W - PAD * 2, 7, 'bold')) + PAD * 2)));
  const BOXES_H = 12 + boxRowHeights.reduce((a, b) => a + b, 0);

  const checks = finalChecks(r);
  const CHECK_LABEL_W = 136;
  const checksH = 12 + checks.reduce((s, [l, v]) => s + Math.max(pdf.textHeight(l, CHECK_LABEL_W - PAD * 2, SIZE, 'bold'), pdf.textHeight(v, RIGHT_W - CHECK_LABEL_W - PAD * 2, SIZE)) + PAD * 2, 0);
  const notes = r.notes?.trim() || '';
  const notesTextH = pdf.textHeight(notes || ' ', RIGHT_W - PAD * 2, SIZE);

  const TITLE_H = 36, BOTTOM_H = 70, FOOTER_H = 30, GROUP_H = 11;
  const usable = pdf.height - M - FOOTER_H;
  const cellsOf = (from: number, to: number) => r.appliances.slice(from, to).map((a, i) => applianceCells(a, from + i + 1, landlord, notices));
  const pageHeight = (from: number, to: number) => {
    const c = cellsOf(from, to);
    const left = tableH(detailCols, c.map((x) => x.details)) + 4 + tableH(inspectCols, c.map((x) => x.inspection));
    const right = checksH + 4 + 12 + notesTextH + PAD * 2;
    return M + TITLE_H + BOXES_H + 6 + Math.max(left, right) + 6 + GROUP_H + tableH(defectCols, c.map((x) => x.defects)) + 6 + BOTTOM_H;
  };

  // Split the appliances into pages: at most 6 a page, fewer if long notes or defects need the room.
  const pages: [number, number][] = [];
  let from = 0;
  do {
    let to = Math.min(from + PER_PAGE, r.appliances.length);
    while (to - from > 1 && pageHeight(from, to) > usable) to--;
    pages.push([from, to]);
    from = to;
  } while (from < r.appliances.length);

  pages.forEach(([a, b], p) => {
    if (p > 0) pdf.newPage('landscape');
    drawPage(a, b, p > 0);
  });

  function drawPage(from: number, to: number, continued: boolean) {
    let y = M;
    // Title row: title, 2×2 grid (date · ref / Gas Safe no. · record no.), logo top right.
    pdf.text(continued ? `${title} (continued)` : title, M, y + 2, { size: 13, font: 'bold', color: NAVY, width: 330 });
    const note = input.status === 'void' ? 'CANCELLED – DO NOT USE' : r.replaces ? `Corrects record ${r.replaces}` : '';
    if (note) pdf.text(note, M, y + 22, { size: 7.5, font: 'bold', color: input.status === 'void' ? UNSAFE_RED : SOFT, width: 330 });
    const labelW = [64, 52], valueW = [80, 90];
    const grid: [string, string][][] = [[['Date', shortDate(r.checkDate)], ['Ref', r.ref?.trim() || '—']], [['Gas Safe Reg No', biz.gasSafeNumber || '—'], ['Record no.', input.number]]];
    grid.forEach((row, ri) => {
      let x = M + 340;
      const gy = y + ri * 15;
      row.forEach(([k, v], ci) => {
        pdf.rect(x, gy, labelW[ci], 15, { fill: TINT, stroke: BORDER, lineWidth: 0.6 });
        pdf.text(k, x + PAD, gy + 4, { size: 6.6, font: 'bold', color: SOFT, width: labelW[ci] - PAD * 2 });
        x += labelW[ci];
        pdf.rect(x, gy, valueW[ci], 15, { fill: '#ffffff', stroke: BORDER, lineWidth: 0.6 });
        pdf.text(v, x + PAD, gy + 4, { size: 7, font: 'bold', color: INK, width: valueW[ci] - PAD * 2 });
        x += valueW[ci];
      });
    });
    pdf.logo(logo, { right: M + W, y, w: 150, h: 32 });
    y += TITLE_H;

    // Three boxes side by side.
    boxes.forEach((b, i) => {
      const x = M + i * (BOX_W + GAP);
      let by = band(x, y, BOX_W, b.title);
      b.rows.forEach(([k, v], ri) => {
        const h = boxRowHeights[ri];
        pdf.rect(x, by, LABEL_W, h, { fill: TINT, stroke: BORDER, lineWidth: 0.6 });
        pdf.text(k, x + PAD, by + PAD, { size: 7, font: 'bold', color: SOFT, width: LABEL_W - PAD * 2 });
        pdf.rect(x + LABEL_W, by, BOX_W - LABEL_W, h, { fill: '#ffffff', stroke: BORDER, lineWidth: 0.6 });
        pdf.text(v, x + LABEL_W + PAD, by + PAD, { size: 7, color: INK, width: BOX_W - LABEL_W - PAD * 2 });
        by += h;
      });
    });
    y += BOXES_H + 6;

    // Left: appliance details, then inspection details (same row numbers). Right: final checks, then notes.
    const cells = cellsOf(from, to);
    const top = y;
    let ly = table(M, top, detailCols, cells.map((c) => c.details));
    ly = table(M, ly + 4, inspectCols, cells.map((c) => c.inspection));
    const rx = M + LEFT_W + GAP;
    let ry = band(rx, top, RIGHT_W, 'Final check results');
    for (const [label, value, bad] of checks) {
      const h = Math.max(pdf.textHeight(label, CHECK_LABEL_W - PAD * 2, SIZE, 'bold'), pdf.textHeight(value, RIGHT_W - CHECK_LABEL_W - PAD * 2, SIZE)) + PAD * 2;
      pdf.rect(rx, ry, CHECK_LABEL_W, h, { fill: TINT, stroke: BORDER, lineWidth: 0.6 });
      pdf.text(label, rx + PAD, ry + PAD, { size: SIZE, font: 'bold', color: SOFT, width: CHECK_LABEL_W - PAD * 2 });
      pdf.rect(rx + CHECK_LABEL_W, ry, RIGHT_W - CHECK_LABEL_W, h, { fill: '#ffffff', stroke: BORDER, lineWidth: 0.6 });
      pdf.text(value, rx + CHECK_LABEL_W + PAD, ry + PAD, { size: SIZE, font: bad ? 'bold' : 'regular', color: bad ? UNSAFE_RED : INK, width: RIGHT_W - CHECK_LABEL_W - PAD * 2 });
      ry += h;
    }
    ry = band(rx, ry + 4, RIGHT_W, 'Notes');
    const notesBottom = Math.max(ly, ry + notesTextH + PAD * 2);
    pdf.rect(rx, ry, RIGHT_W, notesBottom - ry, { fill: '#ffffff', stroke: BORDER, lineWidth: 0.6 });
    if (notes) pdf.text(notes, rx + PAD, ry + PAD, { size: SIZE, color: INK, width: RIGHT_W - PAD * 2 });
    y = Math.max(ly, notesBottom) + 6;

    // Defects, warning notices and combustion readings (low and high), full width.
    const lowX = M + defectCols.slice(0, 4).reduce((s, c) => s + c.width, 0);
    const lowW = defectCols.slice(4, 7).reduce((s, c) => s + c.width, 0);
    const highW = defectCols.slice(7).reduce((s, c) => s + c.width, 0);
    pdf.rect(M, y, lowX - M, GROUP_H, { fill: CREAM, stroke: BORDER, lineWidth: 0.6 });
    pdf.text('Defects and remedial work', M + PAD, y + 2, { size: 6.6, font: 'bold', color: NAVY, width: lowX - M - PAD * 2 });
    pdf.rect(lowX, y, lowW, GROUP_H, { fill: CREAM, stroke: BORDER, lineWidth: 0.6 });
    pdf.text('Combustion performance readings – Low', lowX + PAD, y + 2, { size: 6.6, font: 'bold', color: NAVY, width: lowW - PAD * 2, align: 'center' });
    pdf.rect(lowX + lowW, y, highW, GROUP_H, { fill: CREAM, stroke: BORDER, lineWidth: 0.6 });
    pdf.text('High', lowX + lowW + PAD, y + 2, { size: 6.6, font: 'bold', color: NAVY, width: highW - PAD * 2, align: 'center' });
    y = table(M, y + GROUP_H, defectCols, cells.map((c) => c.defects)) + 6;

    // Bottom row: next inspection due, record issued by, received by.
    const nextW = 214, sigW = (W - nextW - GAP * 2) / 2;
    const due = dueDate(r);
    pdf.rect(M, y, nextW, BOTTOM_H, { fill: CREAM, stroke: NAVY, lineWidth: 1.2 });
    pdf.text('Next inspection is due before:', M + 8, y + 10, { size: 9, font: 'bold', color: NAVY, width: nextW - 16 });
    pdf.text(due ? longDate(due) : 'Not set', M + 8, y + 28, { size: 17, font: 'bold', color: INK, width: nextW - 16 });

    const signBox = (x: number, heading: string, sig: Signature | null, rows: [string, string][]) => {
      const by = band(x, y, sigW, heading);
      pdf.rect(x, by, sigW, BOTTOM_H - 12, { fill: '#ffffff', stroke: BORDER, lineWidth: 0.6 });
      const sx = x + 6, sy = by + 4, sw = 112, sh = BOTTOM_H - 26;
      pdf.text('Signature', sx, by + BOTTOM_H - 22, { size: 6, color: SOFT, width: sw });
      pdf.line(sx, sy + sh - 2, sx + sw, sy + sh - 2, '#888888', 0.5);
      for (const st of sig ?? []) pdf.stroke(st.map(([px, py]) => [sx + px * sw, sy + py * (sh - 6)] as [number, number]), 0.9);
      const kx = sx + sw + 10, kw = 70, vw = x + sigW - kx - kw - 4;
      rows.forEach(([k, v], i) => {
        pdf.text(k, kx, by + 5 + i * 13, { size: 6.6, font: 'bold', color: SOFT, width: kw });
        pdf.text(v || '—', kx + kw, by + 5 + i * 13, { size: 7, color: INK, width: vw });
      });
    };
    signBox(M + nextW + GAP, 'Record issued by', r.engineerSignature, [['Engineer', r.engineerName || biz.engineerName], ['Gas Safe licence no.', biz.licenceNumber], ['Date', shortDate(r.checkDate)]]);
    signBox(M + nextW + GAP + sigW + GAP, 'Received by', r.customerSignature, [['Name', r.receivedByName ?? ''], ['Position', r.receivedByPosition ? POSITION_LABEL[r.receivedByPosition] : ''], ['Date', r.receivedByName || r.customerSignature ? shortDate(r.checkDate) : '']]);
  }

  // Footer on every page: the plain statement and the page number.
  pdf.eachPage((i, count) => {
    const fy = pdf.height - M - FOOTER_H + 6;
    pdf.text(FOOTER_TEXT, M, fy, { size: 5.8, color: SOFT, width: W - 70 });
    pdf.text(`Page ${i + 1} of ${count}`, M + W - 60, fy, { size: 6.6, color: SOFT, width: 60, align: 'right' });
  });
  return pdf.finish();
}
