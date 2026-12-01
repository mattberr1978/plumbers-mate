import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { saveBusinessDetails } from '@/server/business';
import { createCustomer } from '@/server/customers';
import { getDocument, sendDocument } from '@/server/documents';
import { InvoiceError, createInvoice, invoiceContent, markPaid, runInvoiceReminders, saveInvoiceSettings, sendInvoiceReminder } from '@/server/invoices';
import { findEngineerById } from '@/server/enquiries';
import { insertEngineer } from '../helpers';
import { sql } from 'drizzle-orm';

const sentDay = fixedClock('2026-12-01T10:00:00Z'); // due 2026-12-15
const day = (d: string) => fixedClock(`${d}T10:00:00Z`);
let db: Db; let p: Providers; let eng: Engineer; let customerId: string;
const lines = [{ description: 'Boiler service', quantity: 1, unitPence: 8500 }];
const sentInvoice = async (e = eng) => {
  const d = await createInvoice(db, e, { customerId, lines }, sentDay);
  await sendDocument(db, p, e, d.id, 'sms', sentDay);
  return d;
};
const texts = async () => (await db.execute(sql`select payload->>'body' as body from sim_outbox where kind = 'sms' order by created_at`)).rows as { body: string }[];

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { paperwork: true, invoices: true } } });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
  customerId = (await createCustomer(db, eng, { name: 'Lena Landlord', phone: '07700 900321' })).id;
});

describe('one-tap reminder', () => {
  it('texts a polite reminder with the private link and remembers it', async () => {
    const d = await sentInvoice();
    const r = await sendInvoiceReminder(db, p, eng, d.id, day('2026-12-17'));
    expect(r.ok).toBe(true);
    const all = await texts();
    const body = all[all.length - 1].body;
    expect(body).toContain('INV-0001'); expect(body).toContain('£85.00'); expect(body).toContain('/d/');
    expect(invoiceContent((await getDocument(db, eng.id, d.id))!).remindedAt).toBe('2026-12-17');
  });
  it('uses Gary’s own wording when he has edited it', async () => {
    await saveInvoiceSettings(db, eng.id, { reminderText: 'Hi, {number} ({amount}) is still open: {link}' });
    eng = (await findEngineerById(db, eng.id))!;
    const d = await sentInvoice();
    await sendInvoiceReminder(db, p, eng, d.id, day('2026-12-17'));
    const all = await texts();
    expect(all[all.length - 1].body).toMatch(/^Hi, INV-0001 \(£85\.00\) is still open: .*\/d\//);
  });
  it('only works on a sent, unpaid, overdue invoice', async () => {
    const draft = await createInvoice(db, eng, { customerId, lines }, sentDay);
    expect((await sendInvoiceReminder(db, p, eng, draft.id, day('2026-12-17'))).ok).toBe(false);
    const d = await sentInvoice();
    expect((await sendInvoiceReminder(db, p, eng, d.id, day('2026-12-10'))).ok).toBe(false); // not due yet
    await markPaid(db, eng, d.id, day('2026-12-16'));
    expect((await sendInvoiceReminder(db, p, eng, d.id, day('2026-12-17'))).ok).toBe(false);
  });
  it('does not text someone who has no mobile', async () => {
    const noPhone = (await createCustomer(db, eng, { name: 'No Phone', email: 'a@example.com' })).id;
    const d = await createInvoice(db, eng, { customerId: noPhone, lines }, sentDay);
    await sendDocument(db, p, eng, d.id, 'email', sentDay);
    expect((await sendInvoiceReminder(db, p, eng, d.id, day('2026-12-17'))).ok).toBe(false);
  });
});

describe('automatic reminder at 7 days overdue', () => {
  const autoOn = async () => { await saveInvoiceSettings(db, eng.id, { autoReminder: true }); };
  it('is off unless Gary switches it on', async () => {
    await sentInvoice();
    expect(await runInvoiceReminders(db, p, day('2026-12-30'))).toBe(0);
  });
  it('sends once, 7 days after the due date, and never twice', async () => {
    await autoOn(); const d = await sentInvoice();
    expect(await runInvoiceReminders(db, p, day('2026-12-21'))).toBe(0); // 6 days overdue
    expect(await runInvoiceReminders(db, p, day('2026-12-22'))).toBe(1); // 7 days
    expect(await runInvoiceReminders(db, p, day('2026-12-23'))).toBe(0);
    expect(await runInvoiceReminders(db, p, day('2026-12-22'))).toBe(0);
    expect(invoiceContent((await getDocument(db, eng.id, d.id))!).autoRemindedAt).toBe('2026-12-22');
  });
  it('still sends its one automatic reminder after a hand-sent one', async () => {
    await autoOn(); const d = await sentInvoice();
    await sendInvoiceReminder(db, p, eng, d.id, day('2026-12-17'));
    expect(await runInvoiceReminders(db, p, day('2026-12-23'))).toBe(1);
  });
  it('skips paid invoices', async () => {
    await autoOn(); const d = await sentInvoice();
    await markPaid(db, eng, d.id, day('2026-12-20'));
    expect(await runInvoiceReminders(db, p, day('2026-12-30'))).toBe(0);
  });
});

describe('flag off', () => {
  it('does nothing and sends nothing', async () => {
    const d = await sentInvoice();
    await saveInvoiceSettings(db, eng.id, { autoReminder: true });
    const off = await insertEngineer(db, { settings: { features: { paperwork: true, invoices: false } } });
    await expect(sendInvoiceReminder(db, p, off, d.id, day('2026-12-17'))).rejects.toBeInstanceOf(InvoiceError);
    // Switch the feature off for the engineer who has the reminder on: the cron skips them.
    await db.execute(sql`update engineers set settings = jsonb_set(settings, '{features,invoices}', 'false') where id = ${eng.id}`);
    const before = (await texts()).length;
    expect(await runInvoiceReminders(db, p, day('2026-12-30'))).toBe(0);
    expect((await texts()).length).toBe(before);
  });
});
