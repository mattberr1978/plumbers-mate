import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { customers, enquiries, properties, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { canAccessFile, listInbox } from '@/server/inbox';
import {
  DuplicateOrderError, SurveyError, addSurvey, countNewSurveys, createJobFromSurvey, dismissSurvey, duplicateOrder, getSurvey, listSurveys,
  partsListText, setMaterialGot, surveysOn,
} from '@/server/surveys';
import { insertEngineer } from '../helpers';

const NOW = fixedClock('2026-12-07T10:00:00Z');
const demo = (f: string) => readFileSync(`data/demo-surveys/${f}`, 'utf8');
let db: Db; let p: Providers; let eng: Engineer;
const mine = <T>(fn: (tx: Parameters<Parameters<typeof withTenant>[2]>[0]) => Promise<T>, e = eng) => withTenant(db, e.id, fn);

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

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { surveysIn: true, paperwork: true } } });
});

async function lewisham() {
  const s = await addSurvey(db, p, eng, { text: demo('lewisham-lettings-order.txt') }, NOW);
  return { s, order: s.read[0] };
}

describe('the switch', () => {
  it('needs both Surveys and Business details on', async () => {
    expect(surveysOn(eng)).toBe(true);
    const off = await insertEngineer(db, { settings: { features: { surveysIn: false, paperwork: true } } });
    const noPaperwork = await insertEngineer(db, { settings: { features: { surveysIn: true, paperwork: false } } });
    expect(surveysOn(off)).toBe(false);
    expect(surveysOn(noPaperwork)).toBe(false);
    await expect(addSurvey(db, p, off, { text: 'Order no: X-1' }, NOW)).rejects.toThrow(SurveyError);
  });
});

describe('adding a survey', () => {
  it('pasted text is read straight away', async () => {
    const { s, order } = await lewisham();
    expect(s).toMatchObject({ status: 'new', engineerId: eng.id });
    expect(order).toMatchObject({ orderRef: 'LL-20418', postcode: 'SE13 5AB' });
    expect(await countNewSurveys(db, eng.id)).toBe(1);
    expect((await listSurveys(db, eng.id)).map((x) => x.id)).toEqual([s.id]);
  });

  it('a PDF with text is kept and read', async () => {
    const pdf = await makePdf((doc) => { for (const line of demo('lewisham-lettings-order.txt').split('\n')) doc.text(line || ' '); });
    const s = await addSurvey(db, p, eng, { pdf: { name: 'order.pdf', data: pdf } }, NOW);
    expect(s.fileKeys).toHaveLength(1);
    expect((await p.files.get(s.fileKeys[0]))?.contentType).toBe('application/pdf');
    expect(s.read[0]).toMatchObject({ orderRef: 'LL-20418', postcode: 'SE13 5AB' });
    expect(s.read[0].works).toHaveLength(3);
  });

  it('scanned PDF with no text: saved, read is empty', async () => {
    const s = await addSurvey(db, p, eng, { pdf: { name: 'scan.pdf', data: await makePdf((doc) => { doc.rect(40, 40, 300, 200).fill('#999'); }) } }, NOW);
    expect(s.fileKeys).toHaveLength(1);
    expect(s.read).toEqual([]);
  });

  it('photos are kept (the demo reader cannot read them, so Gary fills it in)', async () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const s = await addSurvey(db, p, eng, { photos: [{ name: 'a.jpg', type: 'image/jpeg', data: jpg }, { name: 'b.jpg', type: 'image/jpeg', data: jpg }] }, NOW);
    expect(s.fileKeys).toHaveLength(2);
    expect(s.read).toEqual([]);
    // Gary can open them; nobody else can.
    const other = await insertEngineer(db);
    expect(await canAccessFile(db, eng.id, s.fileKeys[0])).toBe(true);
    expect(await canAccessFile(db, other.id, s.fileKeys[0])).toBe(false);
  });

  it('refuses nothing, too much text, a fake PDF, a big PDF and non-photos', async () => {
    await expect(addSurvey(db, p, eng, {}, NOW)).rejects.toThrow('Add a PDF, photos or paste the text');
    await expect(addSurvey(db, p, eng, { text: 'x'.repeat(20_001) }, NOW)).rejects.toThrow(/too long/);
    await expect(addSurvey(db, p, eng, { pdf: { name: 'a.pdf', data: new TextEncoder().encode('hello') } }, NOW)).rejects.toThrow(/isn.t a PDF/);
    const big = new Uint8Array(10 * 1024 * 1024 + 1); big.set(new TextEncoder().encode('%PDF-1.4'));
    await expect(addSurvey(db, p, eng, { pdf: { name: 'a.pdf', data: big } }, NOW)).rejects.toThrow(/over 10MB/);
    await expect(addSurvey(db, p, eng, { photos: [{ name: 'x.svg', type: 'image/svg+xml', data: new Uint8Array([1]) }] }, NOW)).rejects.toThrow(/isn.t a photo/);
  });

  it('another engineer cannot see my surveys', async () => {
    const { s } = await lewisham();
    const other = await insertEngineer(db, { settings: { features: { surveysIn: true, paperwork: true } } });
    expect(await getSurvey(db, other.id, s.id)).toBeNull();
    expect(await listSurveys(db, other.id)).toEqual([]);
    expect(await countNewSurveys(db, other.id)).toBe(0);
    await expect(createJobFromSurvey(db, p, other, s.id, 0, s.read[0], {}, NOW)).rejects.toThrow('Survey not found');
  });
});

describe('turning it into a job', () => {
  it('creates a job with order ref, works and materials from the demo order', async () => {
    const { s, order } = await lewisham();
    const { enquiryId } = await createJobFromSurvey(db, p, eng, s.id, 0, order, {}, NOW);
    const [e] = await mine((tx) => tx.select().from(enquiries));
    expect(e).toMatchObject({
      id: enquiryId, source: 'manual', jobType: 'other', status: 'open', orderRef: 'LL-20418', targetDate: '2026-12-18',
      customerName: 'Lewisham Lettings Ltd', address: 'Flat 2, 14 Elm Road, London', postcode: 'SE13 5AB',
      summary: 'Heating pump noisy and intermittent – replace pump', orderPriority: 'urgent', transcript: null,
    });
    expect(e.works).toHaveLength(3);
    expect(e.materials[0]).toMatchObject({ item: 'Grundfos UPS2 pump', qty: 1, code: 'UPS2-15-60' });
    // Not booked yet: it sits in the inbox to sort.
    expect((await listInbox(db, eng.id, NOW)).map((r) => r.id)).toContain(enquiryId);
    // The client is saved as a letting agent, the property with the tenant, so Gary can ring them.
    const [c] = await mine((tx) => tx.select().from(customers));
    expect(c).toMatchObject({ kind: 'agent', companyName: 'Lewisham Lettings Ltd', name: 'Lewisham Lettings Ltd' });
    const [prop] = await mine((tx) => tx.select().from(properties));
    expect(prop).toMatchObject({ customerId: c.id, address: 'Flat 2, 14 Elm Road, London', postcode: 'SE13 5AB', tenantName: 'Ms Jo Adeyemi', tenantPhone: '+447700900418', rented: true });
    expect(e.customerId).toBe(c.id);
    // No texts go to anyone.
    expect(await db.select().from(simOutbox)).toHaveLength(0);
    const after = await getSurvey(db, eng.id, s.id);
    expect(after).toMatchObject({ status: 'job_created', jobIds: [enquiryId] });
    expect(await countNewSurveys(db, eng.id)).toBe(0);
  });

  it('Gary’s edits win over what was read', async () => {
    const { s, order } = await lewisham();
    await createJobFromSurvey(db, p, eng, s.id, 0, { ...order, orderRef: 'LL-99999', works: ['Replace pump only'], materials: [order.materials[0]] }, {}, NOW);
    const [e] = await mine((tx) => tx.select().from(enquiries));
    expect(e).toMatchObject({ orderRef: 'LL-99999', works: ['Replace pump only'], summary: 'Replace pump only' });
    expect(e.materials).toHaveLength(1);
  });

  it('the same client and address next time reuse the saved customer and property', async () => {
    const first = await lewisham();
    await createJobFromSurvey(db, p, eng, first.s.id, 0, first.order, {}, NOW);
    const again = await addSurvey(db, p, eng, { text: demo('lewisham-lettings-order.txt').replace('LL-20418', 'LL-20500') }, NOW);
    await createJobFromSurvey(db, p, eng, again.id, 0, again.read[0], {}, NOW);
    expect(await mine((tx) => tx.select().from(customers))).toHaveLength(1);
    expect(await mine((tx) => tx.select().from(properties))).toHaveLength(1);
    expect(await mine((tx) => tx.select().from(enquiries))).toHaveLength(2);
  });

  it('duplicate order number warns and does not create', async () => {
    const first = await lewisham();
    const { enquiryId } = await createJobFromSurvey(db, p, eng, first.s.id, 0, first.order, {}, NOW);
    expect(await duplicateOrder(db, eng.id, 'll-20418')).toEqual({ enquiryId, where: 'Flat 2, 14 Elm Road, London' });
    const again = await lewisham();
    const err = await createJobFromSurvey(db, p, eng, again.s.id, 0, again.order, {}, NOW).catch((e) => e);
    expect(err).toBeInstanceOf(DuplicateOrderError);
    expect(err.message).toBe('Already a job: LL-20418 at Flat 2, 14 Elm Road, London');
    expect(err.enquiryId).toBe(enquiryId);
    expect(await mine((tx) => tx.select().from(enquiries))).toHaveLength(1);
  });

  it('allowDuplicate creates it anyway', async () => {
    const first = await lewisham();
    await createJobFromSurvey(db, p, eng, first.s.id, 0, first.order, {}, NOW);
    const again = await lewisham();
    await createJobFromSurvey(db, p, eng, again.s.id, 0, again.order, { allowDuplicate: true }, NOW);
    expect(await mine((tx) => tx.select().from(enquiries))).toHaveLength(2);
  });

  it('another engineer’s order numbers never count as duplicates', async () => {
    const first = await lewisham();
    await createJobFromSurvey(db, p, eng, first.s.id, 0, first.order, {}, NOW);
    const other = await insertEngineer(db, { settings: { features: { surveysIn: true, paperwork: true } } });
    expect(await duplicateOrder(db, other.id, 'LL-20418')).toBeNull();
  });

  it('two orders in one survey: each becomes its own job, and the survey is done once both are', async () => {
    const s = await addSurvey(db, p, eng, { text: demo('two-orders.txt') }, NOW);
    expect(s.read).toHaveLength(2);
    const a = await createJobFromSurvey(db, p, eng, s.id, 1, s.read[1], {}, NOW);
    expect(await getSurvey(db, eng.id, s.id)).toMatchObject({ status: 'new', jobIds: [null, a.enquiryId] });
    await expect(createJobFromSurvey(db, p, eng, s.id, 1, s.read[1], { allowDuplicate: true }, NOW)).rejects.toThrow('That job is already made');
    const b = await createJobFromSurvey(db, p, eng, s.id, 0, s.read[0], {}, NOW);
    expect(await getSurvey(db, eng.id, s.id)).toMatchObject({ status: 'job_created', jobIds: [b.enquiryId, a.enquiryId] });
  });

  it('nothing read: Gary fills it in by hand and it still becomes a job', async () => {
    const s = await addSurvey(db, p, eng, { text: 'Please can you look at the boiler at the flat, thanks' }, NOW);
    expect(s.read).toEqual([]);
    await expect(createJobFromSurvey(db, p, eng, s.id, 0, { client: 'Riverside Homes HA', orderRef: null, address: '', postcode: null, tenantName: null, tenantPhone: null, targetDate: null, priority: null, works: [], materials: [] }, {}, NOW))
      .rejects.toThrow('Add the job’s house number and street');
    await expect(createJobFromSurvey(db, p, eng, s.id, 0, { client: '', orderRef: null, address: '3 Wharf Close', postcode: 'SE8 3QT', tenantName: null, tenantPhone: null, targetDate: null, priority: null, works: [], materials: [] }, {}, NOW))
      .rejects.toThrow('Add who sent it');
    const { enquiryId } = await createJobFromSurvey(db, p, eng, s.id, 0, { client: 'Riverside Homes HA', orderRef: null, address: '3 Wharf Close', postcode: 'SE8 3QT', tenantName: null, tenantPhone: null, targetDate: null, priority: null, works: ['Look at boiler'], materials: [] }, {}, NOW);
    expect(enquiryId).toBeTruthy();
  });

  it('a dismissed survey can’t be made into a job', async () => {
    const { s, order } = await lewisham();
    await dismissSurvey(db, eng, s.id);
    expect(await countNewSurveys(db, eng.id)).toBe(0);
    await expect(createJobFromSurvey(db, p, eng, s.id, 0, order, {}, NOW)).rejects.toThrow('Survey not found');
  });
});

describe('materials and the parts list', () => {
  it('ticking a material off saves it', async () => {
    const { s, order } = await lewisham();
    const { enquiryId } = await createJobFromSurvey(db, p, eng, s.id, 0, order, {}, NOW);
    await setMaterialGot(db, eng, enquiryId, 0, true);
    let [e] = await mine((tx) => tx.select().from(enquiries));
    expect(e.materials.map((m) => !!m.got)).toEqual([true, false, false, false]);
    await setMaterialGot(db, eng, enquiryId, 0, false);
    [e] = await mine((tx) => tx.select().from(enquiries));
    expect(e.materials[0].got).toBe(false);
    await expect(setMaterialGot(db, eng, enquiryId, 9, true)).rejects.toThrow();
  });

  it('parts list has the items and never the tenant phone', async () => {
    const { s, order } = await lewisham();
    await createJobFromSurvey(db, p, eng, s.id, 0, order, {}, NOW);
    const [e] = await mine((tx) => tx.select().from(enquiries));
    const text = partsListText(eng, e);
    expect(text).toBe([
      'Parts for LL-20418 – Flat 2, 14 Elm Road, London, SE13 5AB:',
      '1 x Grundfos UPS2 pump (UPS2-15-60)',
      '2 x 22mm pump valves',
      '1 pack PTFE tape',
      '1 x Inhibitor',
      'Thanks, Gary (Gary Gas)',
    ].join('\n'));
    expect(text).not.toContain('900418');
    expect(text).not.toContain('Adeyemi');
  });
});
