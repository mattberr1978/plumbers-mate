/**
 * A tiny PDF writer: A4 pages, the built-in Helvetica fonts, text and lines. No dependencies.
 * Enough for plain, print-friendly documents. Text is encoded as WinAnsi (so £ and – work).
 */
export const A4 = { w: 595.28, h: 841.89 };

type Font = 'F1' | 'F2'; // regular, bold

const WIN_ANSI: Record<string, number> = { '–': 0x96, '—': 0x97, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '€': 0x80, '•': 0x95, '…': 0x85 };

function encode(text: string): string {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    const b = WIN_ANSI[ch] ?? (c >= 32 && c <= 255 ? c : c === 10 || c === 9 ? 32 : 63);
    const s = String.fromCharCode(b);
    out += s === '\\' || s === '(' || s === ')' ? `\\${s}` : s;
  }
  return out;
}

/** Approximate text width in points (Helvetica averages about half an em). */
export function textWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) w += /[ilIjtf.,:;'|!]/.test(ch) ? 0.28 : /[mwMW@]/.test(ch) ? 0.82 : /[A-Z0-9]/.test(ch) ? 0.64 : 0.52;
  return w * size * (bold ? 1.06 : 1);
}

export function wrap(text: string, size: number, maxWidth: number, bold = false): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(next, size, bold) > maxWidth) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

export class PdfPage {
  ops: string[] = [];
  text(x: number, y: number, s: string, size = 10, font: Font = 'F1', gray = 0) {
    this.ops.push(`BT ${gray} g /${font} ${size} Tf ${x.toFixed(2)} ${(A4.h - y).toFixed(2)} Td (${encode(s)}) Tj ET`);
  }
  rule(x1: number, y: number, x2: number, width = 0.6, gray = 0.6) {
    this.ops.push(`${gray} G ${width} w ${x1.toFixed(2)} ${(A4.h - y).toFixed(2)} m ${x2.toFixed(2)} ${(A4.h - y).toFixed(2)} l S`);
  }
  /** A hand-drawn line through points (used for signatures). */
  stroke(points: [number, number][], width = 1.2) {
    if (points.length < 2) return;
    const [f, ...rest] = points;
    this.ops.push(`0 G ${width} w 1 J 1 j ${f[0].toFixed(2)} ${(A4.h - f[1]).toFixed(2)} m ${rest.map(([x, y]) => `${x.toFixed(2)} ${(A4.h - y).toFixed(2)} l`).join(' ')} S`);
  }
  rect(x: number, y: number, w: number, h: number, gray: number) {
    this.ops.push(`${gray} g ${x.toFixed(2)} ${(A4.h - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }
}

export function buildPdf(pages: PdfPage[], info: { title: string; author?: string }): Uint8Array {
  const objs: string[] = [];
  const add = (body: string) => { objs.push(body); return objs.length; };
  const catalog = add('');
  const pagesObj = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  for (const pg of pages) {
    const stream = pg.ops.join('\n');
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  const infoObj = add(`<< /Title (${encode(info.title)}) /Producer (Plumbers Mate)${info.author ? ` /Author (${encode(info.author)})` : ''} >>`);
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${infoObj} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // All characters are <= 0xFF, so latin1 keeps byte offsets equal to string offsets.
  return Uint8Array.from(Buffer.from(out, 'latin1'));
}
