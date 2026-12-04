import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Opens a PDF the way a reader would and returns each page's size and text layer. */
export async function readPdf(bytes: Uint8Array) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0 }).promise;
  const pages: { width: number; height: number; text: string }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const [, , width, height] = page.view;
    const content = await page.getTextContent();
    pages.push({ width, height, text: content.items.map((it) => ('str' in it ? it.str : '')).join(' ') });
  }
  return { count: pdf.numPages, pages, text: pages.map((p) => p.text).join('\n') };
}

/** Every piece of text with where it sits on the page (rounded), for layout snapshots. */
export async function readPdfLayout(bytes: Uint8Array) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0 }).promise;
  const items: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const content = await (await pdf.getPage(i)).getTextContent();
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      items.push(`p${i} ${Math.round(it.transform[4])},${Math.round(it.transform[5])} ${it.str}`);
    }
  }
  return items;
}
