/**
 * L3: the text inside a PDF, line by line (pdf.js). A scanned PDF has no text layer, so this gives '' – and so does
 * anything that isn't really a PDF. Never throws: the caller then asks Gary to type the details in.
 */
export async function pdfText(data: Uint8Array): Promise<string> {
  try {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(data), useSystemFonts: false, verbosity: 0, isEvalSupported: false });
    const pdf = await task.promise;
    const out: string[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 20); i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      let line = '';
      for (const it of content.items) {
        if (!('str' in it)) continue;
        line += it.str;
        if (it.hasEOL) { out.push(line); line = ''; }
      }
      if (line) out.push(line);
    }
    await task.destroy();
    return out.join('\n').trim();
  } catch (e) {
    console.error('Could not read PDF text:', (e as Error).message);
    return '';
  }
}
