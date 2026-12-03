/**
 * The PDF engine shared by certificates and invoices. Pure JavaScript (pdfkit), no browser, small enough for a
 * 512 MB server. Fonts are embedded (DejaVu Sans Condensed, a free licence – see font-files/LICENSE.txt) so
 * £, –, ’ and ₂ all print. Coordinates are in points, measured from the top-left of the page.
 */
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';

export type Orientation = 'portrait' | 'landscape';
export type Font = 'regular' | 'bold';

const A4_PORTRAIT = { w: 595.28, h: 841.89 };
const FONT_DIR = path.join(process.cwd(), 'src', 'lib', 'pdf', 'font-files');
const FONT_FILES: Record<Font, string> = { regular: 'DejaVuSansCondensed.ttf', bold: 'DejaVuSansCondensed-Bold.ttf' };
const fontBytes: Partial<Record<Font, Buffer>> = {};
const loadFont = (f: Font) => (fontBytes[f] ??= fs.readFileSync(path.join(FONT_DIR, FONT_FILES[f])));

/** Logos: PNG or JPG, at most 1 MB. */
export const MAX_LOGO_BYTES = 1_000_000;
export function isLogoImage(b: Uint8Array): boolean {
  if (b.length === 0 || b.length > MAX_LOGO_BYTES) return false;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const jpg = b[0] === 0xff && b[1] === 0xd8;
  return png || jpg;
}

export interface TableColumn { header: string; width: number; align?: 'left' | 'right' | 'center' }
export interface TableCell { text: string; bold?: boolean; fill?: string; color?: string }
export interface TableOptions {
  x: number;
  y: number;
  columns: TableColumn[];
  rows: (string | TableCell)[][];
  size?: number;
  headerFill?: string;
  headerColor?: string;
  borderColor?: string;
  padding?: number;
  /** Where a new page's table starts (defaults to the page margin). */
  topOnNewPage?: number;
  /** Lowest point a row may reach before moving to a new page. */
  bottom?: number;
}

export class Pdf {
  readonly doc: InstanceType<typeof PDFDocument>;
  readonly width: number;
  readonly height: number;
  readonly margin: number;
  pageCount = 1;
  private chunks: Buffer[] = [];
  private done: Promise<Uint8Array>;

  constructor(opts: { title: string; author?: string; orientation?: Orientation; margin?: number }) {
    const landscape = opts.orientation === 'landscape';
    this.width = landscape ? A4_PORTRAIT.h : A4_PORTRAIT.w;
    this.height = landscape ? A4_PORTRAIT.w : A4_PORTRAIT.h;
    this.margin = opts.margin ?? 40;
    this.doc = new PDFDocument({ size: [A4_PORTRAIT.w, A4_PORTRAIT.h], layout: landscape ? 'landscape' : 'portrait', margin: 0, autoFirstPage: true, compress: true, bufferPages: true, info: { Title: opts.title, Author: opts.author ?? '', Producer: 'Plumbers Mate' } });
    this.doc.registerFont('regular', loadFont('regular'));
    this.doc.registerFont('bold', loadFont('bold'));
    this.doc.font('regular');
    this.done = new Promise((resolve, reject) => {
      this.doc.on('data', (c: Buffer) => this.chunks.push(c));
      this.doc.on('end', () => resolve(new Uint8Array(Buffer.concat(this.chunks))));
      this.doc.on('error', reject);
    });
  }

  get contentWidth() { return this.width - this.margin * 2; }

  newPage(orientation?: Orientation) {
    this.doc.addPage(orientation ? { size: [A4_PORTRAIT.w, A4_PORTRAIT.h], layout: orientation, margin: 0 } : undefined);
    this.pageCount++;
  }

  /** Height a piece of text takes when wrapped to `width`. */
  textHeight(s: string, width: number, size = 10, font: Font = 'regular'): number {
    this.doc.font(font).fontSize(size);
    return this.doc.heightOfString(s, { width });
  }

  textWidth(s: string, size = 10, font: Font = 'regular'): number {
    this.doc.font(font).fontSize(size);
    return this.doc.widthOfString(s);
  }

  /** Draws wrapped text and returns the y just below it. */
  text(s: string, x: number, y: number, o: { size?: number; font?: Font; color?: string; width?: number; align?: 'left' | 'right' | 'center' } = {}): number {
    const size = o.size ?? 10;
    this.doc.font(o.font ?? 'regular').fontSize(size).fillColor(o.color ?? '#111111');
    const opts = { width: o.width ?? this.width - this.margin - x, align: o.align ?? 'left', lineBreak: true };
    this.doc.text(s, x, y, opts);
    return y + this.doc.heightOfString(s, opts);
  }

  rect(x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; lineWidth?: number; radius?: number } = {}) {
    const d = this.doc;
    if (o.radius) d.roundedRect(x, y, w, h, o.radius); else d.rect(x, y, w, h);
    if (o.fill && o.stroke) d.lineWidth(o.lineWidth ?? 0.7).fillAndStroke(o.fill, o.stroke);
    else if (o.fill) d.fill(o.fill);
    else d.lineWidth(o.lineWidth ?? 0.7).stroke(o.stroke ?? '#888888');
  }

  line(x1: number, y1: number, x2: number, y2: number, color = '#888888', width = 0.7) {
    this.doc.lineWidth(width).strokeColor(color).moveTo(x1, y1).lineTo(x2, y2).stroke();
  }

  /** A hand-drawn stroke through points. */
  stroke(points: [number, number][], width = 1.2) {
    if (points.length < 2) return;
    const d = this.doc;
    d.lineWidth(width).lineCap('round').lineJoin('round').strokeColor('#000000').moveTo(points[0][0], points[0][1]);
    for (const [x, y] of points.slice(1)) d.lineTo(x, y);
    d.stroke();
  }

  /** Fits an image inside a box, right-aligned and top-aligned. Quietly skips anything that isn't a PNG/JPG under 1 MB. */
  logo(bytes: Uint8Array | null | undefined, box: { right: number; y: number; w: number; h: number }): boolean {
    if (!bytes || !isLogoImage(bytes)) return false;
    try {
      this.doc.image(Buffer.from(bytes), box.right - box.w, box.y, { fit: [box.w, box.h], align: 'right' });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * A table with a coloured header row, bordered cells, wrapped text and rows that grow to fit.
   * Moves to a new page (repeating the header) when a row would run off the bottom. Returns the y below the table.
   */
  table(o: TableOptions): number {
    const size = o.size ?? 9;
    const pad = o.padding ?? 4;
    const bottom = o.bottom ?? this.height - this.margin;
    const border = o.borderColor ?? '#9aa3ad';
    let y = o.y;
    const norm = (c: string | TableCell): TableCell => (typeof c === 'string' ? { text: c } : c);
    const rowHeight = (cells: TableCell[], headerRow: boolean) =>
      Math.max(...cells.map((c, i) => this.textHeight(c.text || ' ', o.columns[i].width - pad * 2, size, headerRow || c.bold ? 'bold' : 'regular'))) + pad * 2;
    const drawRow = (cells: TableCell[], headerRow: boolean) => {
      const h = rowHeight(cells, headerRow);
      let x = o.x;
      cells.forEach((c, i) => {
        const col = o.columns[i];
        const fill = headerRow ? (o.headerFill ?? '#1f3a5f') : c.fill;
        this.rect(x, y, col.width, h, { fill, stroke: border, lineWidth: 0.6 });
        this.text(c.text, x + pad, y + pad, { size, font: headerRow || c.bold ? 'bold' : 'regular', color: headerRow ? (o.headerColor ?? '#ffffff') : (c.color ?? '#111111'), width: col.width - pad * 2, align: col.align });
        x += col.width;
      });
      y += h;
    };
    const header = o.columns.map((c) => ({ text: c.header }));
    drawRow(header, true);
    for (const r of o.rows) {
      const cells = r.map(norm);
      const h = rowHeight(cells, false);
      if (y + h > bottom) {
        this.newPage();
        y = o.topOnNewPage ?? this.margin;
        drawRow(header, true);
      }
      drawRow(cells, false);
    }
    return y;
  }

  /** Runs `fn(pageIndex, pageCount)` on every page (for footers such as “Page 1 of 2”). */
  eachPage(fn: (index: number, count: number) => void) {
    const range = this.doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      this.doc.switchToPage(range.start + i);
      fn(i, range.count);
    }
  }

  async finish(): Promise<Uint8Array> {
    this.doc.end();
    return this.done;
  }
}
