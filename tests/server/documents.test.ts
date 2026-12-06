import { describe, it, expect, beforeEach } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, withTenant, type Db } from '@/db/client';
import { documents, messages, simOutbox, type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { FEATURES } from '@/domain/features';
import { getBusinessDetails, saveBusinessDetails } from '@/server/business';
import { readPdf } from '../lib/pdf-helpers';
import { markShared, createDocument, createSampleDocument, documentPdf, getDocument, getPublicDocument, listDocuments, revokeLink, sendDocument, voidDocument } from '@/server/documents';
import { insertEngineer } from '../helpers';

const clock = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
const make = (on: boolean) => insertEngineer(db, { settings: { features: { paperwork: on } } });
const tokenOf = async (id: string) => (await getDocument(db, eng.id, id))!.shareToken!;
const doc = (o: Partial<Parameters<typeof createDocument>[2]> = {}) =>
  createDocument(db, eng, { type: 'sample', customerName: 'Sam Example', customerPhone: '+447700900123', customerEmail: 'sam@example.com', ...o }, clock);
beforeEach(async () => { db = await createTestDb(); p = createFakeProviders(db); eng = await make(true); await saveBusinessDetails(db, eng.id, demoBusinessDetails()); });

it('is registered as a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.paperwork).toMatchObject({ demo: true, live: false });
});

describe('business details', () => {
  it('saves and reads back, with the 14 day / no VAT defaults', async () => {
    const e2 = await make(true);
    const rest: Record<string, unknown> = { ...demoBusinessDetails() };
    delete rest.paymentTermsDays; delete rest.vatRegistered;
    expect(await saveBusinessDetails(db, e2.id, rest)).toEqual({ ok: true });
    expect(await getBusinessDetails(db, e2.id)).toMatchObject({ tradingName: 'Gary Gas', paymentTermsDays: 14, vatRegistered: false });
  });
  it('explains what is wrong in plain words', async () => {
    const res = await saveBusinessDetails(db, eng.id, { ...demoBusinessDetails(), gasSafeNumber: 'abc', sortCode: '12', accountNumber: '1', email: 'nope' });
    expect(res).toMatchObject({ ok: false });
    if (!res.ok) expect(Object.keys(res.errors).sort()).toEqual(['accountNumber', 'email', 'gasSafeNumber', 'sortCode']);
  });
  it("one engineer can't see another's details", async () => {
    const other = await make(true);
    expect(await getBusinessDetails(db, other.id)).toBeNull();
  });
});

describe('documents – on', () => {
  it('numbers each type in its own sequence and keeps them 3 years', async () => {
    const a = await doc(); const b = await doc();
    const inv = await doc({ type: 'invoice' });
    expect([a.number, b.number, inv.number]).toEqual(['DOC-0001', 'DOC-0002', 'INV-0001']);
    expect(a.status).toBe('draft');
    expect(a.keepUntil.toISOString()).toBe('2029-12-02T10:00:00.000Z');
  });

  it("can't be hard-deleted by the app", async () => {
    const a = await doc();
    await expect(withTenant(db, eng.id, (tx) => tx.execute(sql`DELETE FROM documents WHERE id = ${a.id}`))).rejects.toThrow();
    expect(await listDocuments(db, eng.id)).toHaveLength(1);
  });

  it("one engineer can't see or send another's documents", async () => {
    const a = await doc();
    const other = await make(true);
    expect(await listDocuments(db, other.id)).toEqual([]);
    expect(await getDocument(db, other.id, a.id)).toBeNull();
    await expect(sendDocument(db, p, other, a.id, 'sms', clock)).rejects.toThrow(/not found/);
  });

  it('makes a PDF with the engineer’s details', async () => {
    const a = await createSampleDocument(db, eng, clock);
    const bytes = (await documentPdf(db, eng.id, a))!;
    expect(Buffer.from(bytes).toString('latin1').startsWith('%PDF-')).toBe(true);
    expect(Buffer.from(bytes).toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true);
    const pdf = (await readPdf(bytes)).text;
    expect(pdf).toContain('Gary Gas Heating Ltd');
    expect(pdf).toContain('Gas Safe registration no. 000000');
    expect(pdf).toContain('DOC-0001');
    expect(pdf).not.toContain('Sort code'); // no bank block on a non-invoice
  });

  it('still makes a PDF before the business details are saved, using the engineer’s name', async () => {
    const fresh = await make(true);
    const a = await createSampleDocument(db, fresh, clock);
    const pdf = await documentPdf(db, fresh.id, a);
    expect(pdf).toBeTruthy();
    expect((await readPdf(pdf!)).text).toContain(fresh.businessName);
  });

  it('shows bank details only when the document asks for them', async () => {
    const inv = await doc({ type: 'invoice', content: { showBank: true } });
    const pdf = (await readPdf((await documentPdf(db, eng.id, inv))!)).text;
    expect(pdf).toContain('Sort code');
    expect(pdf).toContain('Demo Bank (not real)');
  });

  it('texts a private link (not the contents or bank details) and marks it sent', async () => {
    const a = await doc({ type: 'invoice', content: { showBank: true } });
    expect(await sendDocument(db, p, eng, a.id, 'sms', clock)).toEqual({ ok: true });
    const out = (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string });
    expect(out).toHaveLength(1);
    expect(out[0].to).toBe('+447700900123');
    expect(out[0].body).toMatch(/^Gary Gas: your invoice INV-0001 is ready: http\S+\/d\/[A-Za-z0-9_-]{30,}$/);
    expect(JSON.stringify(await db.select().from(simOutbox))).not.toMatch(/Demo Bank|00-00-00|00000000/);
    expect(JSON.stringify(await db.select().from(messages))).not.toMatch(/Demo Bank|00-00-00/);
    const after = (await getDocument(db, eng.id, a.id))!;
    expect(after).toMatchObject({ status: 'sent' });
    expect(after.sentAt).toEqual(clock.now());
  });

  it('emails the link through the email provider and keeps the same link on a re-send', async () => {
    const a = await doc();
    await sendDocument(db, p, eng, a.id, 'email', clock);
    const t1 = await tokenOf(a.id);
    await sendDocument(db, p, eng, a.id, 'sms', clock);
    expect(await tokenOf(a.id)).toBe(t1);
    const rows = await db.select().from(simOutbox);
    expect(rows.find((r) => r.kind === 'email')?.payload).toMatchObject({ to: 'sam@example.com', subject: 'Gary Gas: your sample document DOC-0001' });
  });

  it('says so when there is no number, no email, or no business details', async () => {
    const noPhone = await doc({ customerPhone: null, customerEmail: null });
    expect(await sendDocument(db, p, eng, noPhone.id, 'sms', clock)).toMatchObject({ ok: false, error: expect.stringMatching(/mobile/) });
    expect(await sendDocument(db, p, eng, noPhone.id, 'email', clock)).toMatchObject({ ok: false, error: expect.stringMatching(/email/) });
    const e2 = await make(true);
    const d2 = await createDocument(db, e2, { type: 'sample', customerName: 'Sam', customerPhone: '+447700900123' }, clock);
    expect(await sendDocument(db, p, e2, d2.id, 'sms', clock)).toMatchObject({ ok: false, error: expect.stringMatching(/business details/) });
    expect(await db.select().from(simOutbox)).toEqual([]);
  });

  it('the private link serves the PDF, and stops when revoked', async () => {
    const a = await doc();
    await sendDocument(db, p, eng, a.id, 'sms', clock);
    const t = await tokenOf(a.id);
    expect((await getPublicDocument(db, t))?.number).toBe('DOC-0001');
    expect(await getPublicDocument(db, 'x'.repeat(30))).toBeNull();
    await revokeLink(db, eng, a.id);
    expect(await getPublicDocument(db, t)).toBeNull();
    await sendDocument(db, p, eng, a.id, 'sms', clock);
    expect(await tokenOf(a.id)).not.toBe(t);
  });

  it('a voided document is kept but its link stops and it cannot be sent', async () => {
    const a = await doc();
    await sendDocument(db, p, eng, a.id, 'sms', clock);
    const t = await tokenOf(a.id);
    await voidDocument(db, eng, a.id, clock);
    expect(await getPublicDocument(db, t)).toBeNull();
    const after = (await getDocument(db, eng.id, a.id))!;
    expect(after.status).toBe('void');
    expect(await sendDocument(db, p, eng, a.id, 'sms', clock)).toMatchObject({ ok: false });
    expect(await db.select().from(documents)).toHaveLength(1);
  });
});

describe('documents – off', () => {
  it('refuses to create or send anything', async () => {
    const off = await make(false);
    await expect(createDocument(db, off, { type: 'sample', customerName: 'Sam' }, clock)).rejects.toThrow(/switched off/);
    await expect(sendDocument(db, p, off, '00000000-0000-0000-0000-000000000000', 'sms', clock)).rejects.toThrow(/switched off/);
  });
});

describe('demo logo', () => {
  it('prints the demo business logo until the engineer uploads their own', async () => {
    const db = await createTestDb();
    const branding = { ownerFirstName: 'Gary', areas: ['Lee'], reviews: [], logoUrl: '/demo/gary-gas-logo.svg' };
    const withLogo = await insertEngineer(db, { branding });
    const plain = await insertEngineer(db);
    const clock = fixedClock('2026-12-04T10:00:00Z');
    const hasImage = async (eng: Engineer) => {
      const d = await createSampleDocument(db, eng, clock);
      return Buffer.from((await documentPdf(db, eng.id, d))!).toString('latin1').includes('/Subtype /Image');
    };
    expect(await hasImage(withLogo)).toBe(true);
    expect(await hasImage(plain)).toBe(false);
  });
});

describe('D2 share from the phone', () => {
  const on = async () => { const e = await insertEngineer(db, { settings: { features: { paperwork: true, shareDocs: true } } }); await saveBusinessDetails(db, e.id, demoBusinessDetails()); return e; };
  const finished = async (e: Engineer) => { const d = await createDocument(db, e, { type: 'sample', customerName: 'Sam Example', customerEmail: 'sam@example.com' }, clock); return d; };
  it('marks a draft as sent and shared, with a private link, and sends no text', async () => {
    const e = await on(); const d = await finished(e);
    const r = await markShared(db, e, d.id, clock);
    expect(r.ok).toBe(true);
    const after = (await getDocument(db, e.id, d.id))!;
    expect(after.status).toBe('sent'); expect(after.sharedAt).toEqual(clock.now()); expect(after.shareToken).toBeTruthy();
    expect(r.ok && r.url).toContain(after.shareToken!);
    expect(await db.select().from(messages)).toHaveLength(0);
  });
  it('keeps the same link when shared again, and a paid invoice stays paid', async () => {
    const e = await on(); const d = await finished(e);
    const a = await markShared(db, e, d.id, clock); const b = await markShared(db, e, d.id, clock);
    expect(a.ok && b.ok && a.url === b.url).toBe(true);
    await withTenant(db, e.id, (tx) => tx.update(documents).set({ status: 'paid' }).where(sql`id = ${d.id}`));
    await markShared(db, e, d.id, clock);
    expect((await getDocument(db, e.id, d.id))!.status).toBe('paid');
  });
  it('cancelled documents can’t be shared', async () => {
    const e = await on(); const d = await finished(e);
    await voidDocument(db, e, d.id, clock);
    expect(await markShared(db, e, d.id, clock)).toMatchObject({ ok: false });
  });
  it('is refused when the flag is off', async () => {
    const e = await insertEngineer(db, { settings: { features: { paperwork: true, shareDocs: false } } });
    await saveBusinessDetails(db, e.id, demoBusinessDetails());
    const d = await finished(e);
    expect(await markShared(db, e, d.id, clock)).toMatchObject({ ok: false });
    expect((await getDocument(db, e.id, d.id))!.sharedAt).toBeNull();
  });
});
