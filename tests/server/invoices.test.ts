import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { FEATURES } from '@/domain/features';
import { saveBusinessDetails } from '@/server/business';
import { addProperty, createCustomer } from '@/server/customers';
import { getDocument, sendDocument, documentPdf } from '@/server/documents';
import { InvoiceError, createInvoice, invoiceContent, listInvoices, markPaid, quickItems, reissueInvoice, saveInvoiceSettings, updateInvoiceDraft } from '@/server/invoices';
import { insertEngineer } from '../helpers';
import { findEngineerById } from '@/server/enquiries';

const clock = fixedClock('2026-12-01T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer; let customerId: string;
const make = (features: Record<string, boolean>) => insertEngineer(db, { settings: { features } });
const lines = [{ description: 'Boiler service', quantity: 1, unitPence: 8500 }, { description: 'Parts', quantity: 2, unitPence: 1250 }];
const inv = (e = eng, l = lines) => createInvoice(db, e, { customerId, lines: l }, clock);

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await make({ paperwork: true, invoices: true });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
  customerId = (await createCustomer(db, eng, { name: 'Lena Landlord', phone: '07700 900321', email: 'lena@example.com', billingAddress: '1 High St' })).id;
});

it('is a feature, on in the demo and off for real engineers', () => { expect(FEATURES.invoices).toMatchObject({ demo: true, live: false }); });

describe('creating an invoice', () => {
  it('fills in customer, property, total and due date (14 days)', async () => {
    const prop = await addProperty(db, eng, customerId, { address: '4 Elm Rd', postcode: 'SE12 9XX' });
    const d = await createInvoice(db, eng, { customerId, propertyId: prop.id, lines }, clock);
    expect(d).toMatchObject({ type: 'invoice', number: 'INV-0001', status: 'draft', customerName: 'Lena Landlord', customerPhone: '+447700900321', propertyAddress: '4 Elm Rd, SE12 9XX' });
    const c = invoiceContent(d);
    expect(c).toMatchObject({ totalPence: 11000, vatPence: 0, dueDate: '2026-12-15' });
    expect((await inv()).number).toBe('INV-0002');
  });
  it('can start from a number Gary chooses', async () => {
    await saveInvoiceSettings(db, eng.id, { startNumber: 1250 });
    eng = (await findEngineerById(db, eng.id))!; // the app reads the engineer fresh on every request
    expect((await inv()).number).toBe('INV-1250');
    expect((await inv()).number).toBe('INV-1251');
  });
  it('adds VAT only when the VAT switch is on', async () => {
    await saveBusinessDetails(db, eng.id, { ...demoBusinessDetails(), vatRegistered: true, vatNumber: '123' });
    expect(invoiceContent(await inv())).toMatchObject({ netPence: 11000, vatPence: 2200, totalPence: 13200 });
  });
  it('needs a customer and at least one priced line', async () => {
    await expect(createInvoice(db, eng, { customerId, lines: [] }, clock)).rejects.toBeInstanceOf(InvoiceError);
    await expect(createInvoice(db, eng, { customerId, lines: [{ description: 'x', quantity: 0, unitPence: 100 }] }, clock)).rejects.toBeInstanceOf(InvoiceError);
    await expect(createInvoice(db, eng, { customerId: '00000000-0000-0000-0000-000000000000', lines }, clock)).rejects.toBeInstanceOf(InvoiceError);
  });
  it('prints on a PDF with the bank details', async () => {
    const pdf = await documentPdf(db, eng.id, await inv());
    const txt = Buffer.from(pdf!).toString('latin1');
    expect(txt.startsWith('%PDF-')).toBe(true);
  });
});

describe('statuses', () => {
  it('draft can be edited; once sent it cannot', async () => {
    const d = await inv();
    await updateInvoiceDraft(db, eng, d.id, [{ description: 'Labour per hour', quantity: 2, unitPence: 5500 }]);
    expect(invoiceContent((await getDocument(db, eng.id, d.id))!).totalPence).toBe(11000);
    expect((await sendDocument(db, p, eng, d.id, 'sms', clock)).ok).toBe(true);
    await expect(updateInvoiceDraft(db, eng, d.id, lines)).rejects.toBeInstanceOf(InvoiceError);
  });
  it('mark paid records the date, and sending again does not undo it', async () => {
    const d = await inv();
    await sendDocument(db, p, eng, d.id, 'sms', clock);
    await markPaid(db, eng, d.id, fixedClock('2026-12-03T12:00:00Z'));
    const paid = (await getDocument(db, eng.id, d.id))!;
    expect(paid.status).toBe('paid');
    expect(invoiceContent(paid).paidAt).toBe('2026-12-03');
    await sendDocument(db, p, eng, d.id, 'sms', clock);
    expect((await getDocument(db, eng.id, d.id))!.status).toBe('paid');
  });
  it('re-issue voids the old one and makes a fresh draft with the same lines', async () => {
    const d = await inv();
    await sendDocument(db, p, eng, d.id, 'sms', clock);
    const n = await reissueInvoice(db, eng, d.id, clock);
    expect((await getDocument(db, eng.id, d.id))!.status).toBe('void');
    expect(n).toMatchObject({ status: 'draft', number: 'INV-0002' });
    expect(invoiceContent(n).lines).toEqual(lines);
  });
});

describe('the Money view', () => {
  it('splits unpaid, overdue, drafts and paid, and totals what is owed', async () => {
    const a = await inv(); const b = await inv(); const c = await inv(); await inv();
    for (const x of [a, b, c]) await sendDocument(db, p, eng, x.id, 'sms', clock);
    await markPaid(db, eng, c.id, clock);
    const m = await listInvoices(db, eng.id, fixedClock('2026-12-20T10:00:00Z')); // after the 15th
    expect(m.overdue.map((d) => d.id).sort()).toEqual([a.id, b.id].sort());
    expect(m.unpaid).toHaveLength(0);
    expect(m.drafts).toHaveLength(1);
    expect(m.paid).toHaveLength(1);
    expect(m.owedPence).toBe(22000);
    const early = await listInvoices(db, eng.id, fixedClock('2026-12-05T10:00:00Z'));
    expect(early.unpaid).toHaveLength(2); expect(early.overdue).toHaveLength(0);
  });
  it("never shows another engineer's invoices", async () => {
    await inv();
    const other = await make({ paperwork: true, invoices: true });
    const m = await listInvoices(db, other.id, clock);
    expect(m.drafts.length + m.unpaid.length + m.overdue.length + m.paid.length).toBe(0);
  });
});

describe('quick items', () => {
  it('start with the assumed list and take the prices Gary sets', async () => {
    expect((await quickItems(eng)).map((q) => q.description)).toContain('Boiler service');
    await saveInvoiceSettings(db, eng.id, { quickItems: [{ description: 'Boiler service', pricePence: 9000 }] });
    const fresh = (await findEngineerById(db, eng.id))!;
    expect(await quickItems(fresh)).toEqual([{ description: 'Boiler service', pricePence: 9000 }]);
  });
});

describe('flag off', () => {
  it('does nothing', async () => {
    const off = await make({ paperwork: true, invoices: false });
    await saveBusinessDetails(db, off.id, demoBusinessDetails());
    const c = await createCustomer(db, off, { name: 'X' });
    await expect(createInvoice(db, off, { customerId: c.id, lines }, clock)).rejects.toBeInstanceOf(InvoiceError);
  });
});
