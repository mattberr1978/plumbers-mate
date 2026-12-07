import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import { fakeSurveyReader } from '@/providers/survey-reader/fake';
import { anthropicSurveyReader } from '@/providers/survey-reader/anthropic';
import { pickSurveyReader } from '@/providers/survey-reader';
import { pdfText } from '@/lib/pdf-text';

const demo = (f: string) => readFileSync(`data/demo-surveys/${f}`, 'utf8');

function makePdf(draw: (doc: PDFKit.PDFDocument) => void): Promise<Uint8Array> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    draw(doc);
    doc.end();
  });
}

describe('fake survey reader', () => {
  it('reads the Lewisham Lettings order', async () => {
    const [o] = await fakeSurveyReader().read({ text: demo('lewisham-lettings-order.txt') });
    expect(o.orderRef).toBe('LL-20418');
    expect(o.postcode).toBe('SE13 5AB');
    expect(o.works).toHaveLength(3);
    expect(o.materials).toContainEqual(expect.objectContaining({ item: 'Grundfos UPS2 pump', qty: 1 }));
  });

  it('two orders give two results', async () => {
    expect(await fakeSurveyReader().read({ text: demo('two-orders.txt') })).toHaveLength(2);
  });

  it('photos only (no text) → nothing read; Gary fills it in', async () => {
    expect(await fakeSurveyReader().read({ images: [new Uint8Array([1, 2, 3])] })).toEqual([]);
  });
});

describe('choosing the reader', () => {
  it('no API key → fake reader is used', () => {
    expect(pickSurveyReader({}).name).toBe('fake');
    expect(pickSurveyReader({ ANTHROPIC_API_KEY: '' }).name).toBe('fake');
    expect(pickSurveyReader({ ANTHROPIC_API_KEY: 'test-key' }).name).toBe('anthropic');
  });
});

describe('AI survey reader', () => {
  const order = {
    client: 'Lewisham Lettings Ltd', orderRef: 'LL-20418', address: 'Flat 2, 14 Elm Road, London', postcode: 'se13 5ab', tenantName: 'Ms Jo Adeyemi', tenantPhone: '07700 900418',
    targetDate: '2026-12-18', priority: 'urgent', works: ['Replace pump'], materials: [{ item: 'Grundfos UPS2 pump', qty: 1, unit: null, code: 'UPS2-15-60', raw: '1 x Grundfos UPS2 pump' }],
  };
  const reply = (text: string, ok = true) => vi.fn(async () => new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status: ok ? 200 : 500 }));

  it('one call, JSON out, checked and tidied', async () => {
    const fetchImpl = reply(`Here you go: {"orders": [${JSON.stringify(order)}]}`);
    const out = await anthropicSurveyReader({ apiKey: 'k', model: 'm', fetchImpl }).read({ text: 'Order no: LL-20418', images: [new Uint8Array([0xff, 0xd8, 0xff])] });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.messages[0].content.some((c: { type: string }) => c.type === 'image')).toBe(true);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ orderRef: 'LL-20418', postcode: 'SE13 5AB', priority: 'urgent' });
    expect(out[0].materials[0]).toMatchObject({ item: 'Grundfos UPS2 pump', qty: 1 });
  });

  it('a bad date or priority is blanked, not trusted', async () => {
    const out = await anthropicSurveyReader({ apiKey: 'k', model: 'm', fetchImpl: reply(JSON.stringify({ orders: [{ ...order, targetDate: 'next Tuesday', priority: 'asap' }] })) }).read({ text: 'x' });
    expect(out[0]).toMatchObject({ targetDate: null, priority: null });
  });

  it.each([
    ['an error from the API', reply('{}', false)],
    ['a reply that is not JSON', reply('Sorry, I cannot read this.')],
    ['JSON of the wrong shape', reply('{"orders": "lots"}')],
  ])('%s → nothing read (Gary fills it in)', async (_name, fetchImpl) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await anthropicSurveyReader({ apiKey: 'k', model: 'm', fetchImpl }).read({ text: 'x' })).toEqual([]);
    spy.mockRestore();
  });

  it('nothing to read → no call made', async () => {
    const fetchImpl = reply('{}');
    expect(await anthropicSurveyReader({ apiKey: 'k', model: 'm', fetchImpl }).read({ text: '  ' })).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('pdfText', () => {
  it('gets the text out of a PDF, line by line', async () => {
    const pdf = await makePdf((doc) => { doc.text('Order no: LL-20418'); doc.text('Address: Flat 2, 14 Elm Road, London SE13 5AB'); });
    const text = await pdfText(pdf);
    expect(text).toContain('Order no: LL-20418');
    expect(text.split('\n').map((l) => l.trim())).toContain('Address: Flat 2, 14 Elm Road, London SE13 5AB');
  });

  it('a scanned PDF with no text layer gives empty text', async () => {
    expect(await pdfText(await makePdf((doc) => { doc.rect(50, 50, 200, 100).fill('#888888'); }))).toBe('');
  });

  it('something that is not a PDF gives empty text, never a crash', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await pdfText(new TextEncoder().encode('not a pdf'))).toBe('');
    spy.mockRestore();
  });
});
