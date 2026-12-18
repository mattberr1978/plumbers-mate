import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { type Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { FEATURES } from '@/domain/features';
import { parsePeriod } from '@/domain/accountant';
import { getBusinessDetails, saveBusinessDetails } from '@/server/business';
import { createCustomer, addProperty } from '@/server/customers';
import { sendDocument } from '@/server/documents';
import { createInvoice, markPaid, reissueInvoice } from '@/server/invoices';
import { accountantCsv, accountantPdf, accountantRows, canExport } from '@/server/accountant';
import { insertEngineer } from '../helpers';
import { readPdf } from '../lib/pdf-helpers';

let db: Db; let p: Providers; let eng: Engineer; let customerId: string;
const nov = parsePeriod('2026-11')!;
const at = (iso: string) => fixedClock(iso);
const line = (pence: number) => [{ description: 'Boiler service', quantity: 1, unitPence: pence }];

async function invoice(pence: number, day: string, opts: { send?: boolean; paidOn?: string } = {}) {
  const d = await createInvoice(db, eng, { customerId, lines: line(pence) }, at(`${day}T10:00:00Z`));
  if (opts.send !== false) await sendDocument(db, p, eng, d.id, 'sms', at(`${day}T11:00:00Z`));
  if (opts.paidOn) await markPaid(db, eng, d.id, at(`${opts.paidOn}T10:00:00Z`));
  return d;
}

beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await insertEngineer(db, { settings: { features: { paperwork: true, invoices: true, accountantExport: true } } });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
  customerId = (await createCustomer(db, eng, { name: 'Lena Landlord', phone: '07700 900321', billingAddress: '1 High St, London SE12 0AA' })).id;
});

it('is a feature, on in the demo and off for real engineers', () => {
  expect(FEATURES.accountantExport).toMatchObject({ demo: true, live: false });
});

describe('who can export', () => {
  it('needs invoices and the export switched on', async () => {
    expect(canExport(eng)).toBe(true);
    expect(canExport(await insertEngineer(db, { settings: { features: { paperwork: true, invoices: true, accountantExport: false } } }))).toBe(false);
    expect(canExport(await insertEngineer(db, { settings: { features: { paperwork: true, invoices: false, accountantExport: true } } }))).toBe(false);
  });
  it('with the export off, nothing comes out', async () => {
    await invoice(8500, '2026-11-03');
    const off = { ...eng, settings: { ...eng.settings, features: { ...eng.settings.features, accountantExport: false } } };
    await expect(accountantRows(db, off, nov, at('2026-12-18T10:00:00Z'))).rejects.toThrow(/switched off/);
  });
});

describe('the invoices in a period', () => {
  it('sent and paid invoices issued in the period, oldest first; drafts, cancelled and other months left out', async () => {
    const paid = await invoice(10000, '2026-11-03', { paidOn: '2026-11-20' });
    await invoice(2500, '2026-11-28');
    await invoice(999, '2026-11-10', { send: false }); // draft
    const old = await invoice(4000, '2026-11-15');
    await reissueInvoice(db, eng, old.id, at('2026-12-02T10:00:00Z')); // old one cancelled; new one is December
    await invoice(700, '2026-10-31');
    await invoice(800, '2026-12-01');
    const rows = await accountantRows(db, eng, nov, at('2026-12-18T10:00:00Z'));
    expect(rows.map((r) => [r.number, r.date, r.totalPence, r.paidDate, r.status])).toEqual([
      [paid.number, '2026-11-03', 10000, '2026-11-20', 'Paid'],
      [expect.any(String), '2026-11-28', 2500, null, 'Overdue'],
    ]);
    expect(rows[0].customer).toBe('Lena Landlord');
    expect(rows[0].jobAddress).toBe('1 High St, London SE12 0AA');
  });
  it('uses the job address when the work was somewhere else', async () => {
    const prop = await addProperty(db, eng, customerId, { address: '4 Elm Road', postcode: 'SE12 8AA' });
    await createInvoice(db, eng, { customerId, propertyId: prop.id, lines: line(5000) }, at('2026-11-05T10:00:00Z'))
      .then((d) => sendDocument(db, p, eng, d.id, 'sms', at('2026-11-05T11:00:00Z')));
    const [r] = await accountantRows(db, eng, nov, at('2026-11-06T10:00:00Z'));
    expect(r.jobAddress).toContain('4 Elm Road');
    expect(r.status).toBe('Unpaid');
  });
  it('a tax year runs 6 April to 5 April', async () => {
    await invoice(100, '2026-04-05');
    await invoice(200, '2026-04-06');
    await invoice(300, '2027-04-05');
    const rows = await accountantRows(db, eng, parsePeriod('tax-2026')!, at('2027-04-10T10:00:00Z'));
    expect(rows.map((r) => r.totalPence)).toEqual([200, 300]);
  });
  it('another engineer’s invoices never appear', async () => {
    await invoice(8500, '2026-11-03');
    const other = await insertEngineer(db, { settings: { features: { paperwork: true, invoices: true, accountantExport: true } } });
    expect(await accountantRows(db, other, nov, at('2026-12-18T10:00:00Z'))).toEqual([]);
  });
});

describe('the files', () => {
  it('CSV has the header and the invoices', async () => {
    await invoice(8500, '2026-11-03', { paidOn: '2026-11-04' });
    const { csv, fileName } = await accountantCsv(db, eng, nov, at('2026-12-18T10:00:00Z'));
    expect(fileName).toBe('Gary Gas invoices November 2026.csv');
    expect(csv.split('\r\n')[0]).toBe('Invoice number,Date,Customer,Job address,Total (£),Paid date,Status');
    expect(csv).toContain(',85.00,2026-11-04,Paid');
  });
  it('one-page PDF summary: invoiced, paid, unpaid', async () => {
    await invoice(10000, '2026-11-03', { paidOn: '2026-11-20' });
    await invoice(2500, '2026-11-28');
    const { pdf, fileName } = await accountantPdf(db, eng, nov, at('2026-12-18T10:00:00Z'));
    expect(fileName).toBe('Gary Gas invoices November 2026.pdf');
    const r = await readPdf(pdf);
    expect(r.count).toBe(1);
    expect(r.text).toContain('Gary Gas');
    expect(r.text).toContain('November 2026');
    expect(r.text).toContain('£125.00');
    expect(r.text).toContain('£100.00');
    expect(r.text).toContain('£25.00');
  });
  it('a period with no invoices still makes both files', async () => {
    const { pdf } = await accountantPdf(db, eng, nov, at('2026-12-18T10:00:00Z'));
    expect((await readPdf(pdf)).text).toContain('No invoices');
    expect((await accountantCsv(db, eng, nov, at('2026-12-18T10:00:00Z'))).csv.split('\r\n')).toHaveLength(2);
  });
});

describe("the accountant's email in Business details", () => {
  it('is saved and checked', async () => {
    expect((await saveBusinessDetails(db, eng.id, { ...demoBusinessDetails(), accountantEmail: 'not an email' })).ok).toBe(false);
    expect((await saveBusinessDetails(db, eng.id, { ...demoBusinessDetails(), accountantEmail: 'books@example.com' })).ok).toBe(true);
    expect((await getBusinessDetails(db, eng.id))?.accountantEmail).toBe('books@example.com');
  });
  it('older saved details without it read as blank', async () => {
    const older: Record<string, unknown> = { ...demoBusinessDetails() };
    delete older.accountantEmail;
    await saveBusinessDetails(db, eng.id, older);
    expect((await getBusinessDetails(db, eng.id))?.accountantEmail).toBe('');
  });
});
