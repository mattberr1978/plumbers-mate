import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import { enquiries, type Engineer } from '@/db/schema';
import { fixedClock } from '@/domain/time';
import { blankAppliance, type Appliance } from '@/domain/gsr';
import { addProperty, createCustomer } from '@/server/customers';
import { startRecord, updateRecord } from '@/server/certificates';
import { createInvoice } from '@/server/invoices';
import { withTenant } from '@/db/client';
import { documents } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { customerHistory, customerRowInfo, hubCustomers, unfinishedRecords } from '@/server/layout-hubs';
import { insertEngineer } from '../helpers';

const clock = fixedClock('2026-12-08T10:00:00Z');
let db: Db; let eng: Engineer;
const done = (): Appliance => ({ ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes', inspected: 'yes', safetyDeviceCorrect: 'yes', ventilationSatisfactory: 'yes', flueVisual: 'pass', flueFlow: 'pass', serviced: 'no', safeToUse: 'yes' });
const markSent = (id: string) => withTenant(db, eng.id, (tx) => tx.update(documents).set({ status: 'sent' }).where(eq(documents.id, id)));

beforeEach(async () => {
  db = await createTestDb();
  eng = await insertEngineer(db, { settings: { features: { paperwork: true, certificates: true, invoices: true } } });
});

describe('Customers hub rows', () => {
  it('counts properties and flags a gas check due within 2 months', async () => {
    const lena = await createCustomer(db, eng, { name: 'Lena Landlord', kind: 'landlord' });
    const flat = await addProperty(db, eng, lena.id, { address: '4 Elm Rd', postcode: 'SE12 9XX' });
    const other = await addProperty(db, eng, lena.id, { address: '6 Elm Rd', postcode: 'SE12 9XX' });
    const hana = await createCustomer(db, eng, { name: 'Hana Home' });
    // Checked 20 Dec last year → due 20 Dec this year: inside 2 months of 8 Dec.
    const rec = await startRecord(db, eng, { customerId: lena.id, propertyId: flat.id }, fixedClock('2025-12-20T10:00:00Z'));
    await markSent(rec.id);
    const info = await customerRowInfo(db, eng, [lena, hana], clock);
    expect(info.get(lena.id)).toEqual({ properties: 2, propertyIds: expect.arrayContaining([flat.id, other.id]), badge: 'due' });
    expect(info.get(hana.id)).toEqual({ properties: 0, propertyIds: [], badge: null });
  });
  it('no badge when gas records are switched off', async () => {
    const off = await insertEngineer(db, { settings: { features: { paperwork: true, certificates: false } } });
    const c = await createCustomer(db, off, { name: 'Lena Landlord', kind: 'landlord' });
    expect((await customerRowInfo(db, off, [c], clock)).get(c.id)).toEqual({ properties: 0, propertyIds: [], badge: null });
  });
});

describe('Customers hub list', () => {
  it('everyone with no search, the 10 most recent for a short search, matches for a real one', async () => {
    for (let i = 1; i <= 12; i++) await createCustomer(db, eng, { name: `Demo Customer ${String(i).padStart(2, '0')}` });
    await createCustomer(db, eng, { name: 'Lena Landlord', kind: 'landlord' });
    const all = await hubCustomers(db, eng.id, undefined);
    expect(all.mode).toBe('all');
    expect(all.list).toHaveLength(13);
    const short = await hubCustomers(db, eng.id, 'Le');
    expect(short.mode).toBe('recent');
    expect(short.list).toHaveLength(10);
    expect(short.list.map((c) => c.name)).toContain('Lena Landlord');
    const found = await hubCustomers(db, eng.id, 'Lena');
    expect(found.mode).toBe('search');
    expect(found.list.map((c) => c.name)).toEqual(['Lena Landlord']);
  });
});

describe('Customer history', () => {
  it('finds their jobs, their own paperwork and the last record at each property', async () => {
    const c = await createCustomer(db, eng, { name: 'Lena Landlord', kind: 'landlord', phone: '07700 900123' });
    const p = await addProperty(db, eng, c.id, { address: '4 Elm Rd', postcode: 'SE12 9XX' });
    const other = await createCustomer(db, eng, { name: 'Bob Brown' });
    const base = { engineerId: eng.id, source: 'missed_call' as const, urgency: 1, phoneKind: 'mobile' as const };
    await db.insert(enquiries).values([
      { ...base, installToken: 'a1', customerPhone: '+447700900123', jobType: 'service_cert' as const },
      { ...base, installToken: 'a2', customerId: c.id },
      { ...base, installToken: 'a3', customerPhone: '+447700900999' },
    ]);
    const rec = await startRecord(db, eng, { customerId: c.id, propertyId: p.id }, clock);
    await markSent(rec.id);
    await startRecord(db, eng, { customerId: c.id, propertyId: p.id }, fixedClock('2026-12-09T10:00:00Z')); // a draft: not "last"
    await createInvoice(db, eng, { customerId: c.id, lines: [{ description: 'Service', quantity: 1, unitPence: 8000 }] }, clock);
    await createInvoice(db, eng, { customerId: other.id, lines: [{ description: 'Service', quantity: 1, unitPence: 8000 }] }, clock);
    const h = await customerHistory(db, eng.id, c);
    expect(h.jobs).toHaveLength(2);
    expect(h.docs.map((d) => d.type).sort()).toEqual(['gas_safety_record', 'gas_safety_record', 'invoice']);
    expect(h.lastRecord.get(p.id)).toBe('2026-12-08');
  });
});

describe('Needs finishing', () => {
  it('lists draft records with the first thing missing and a link to that step', async () => {
    const c = await createCustomer(db, eng, { name: 'Lena Landlord', kind: 'landlord', billingAddress: '1 High St' });
    const p = await addProperty(db, eng, c.id, { address: '4 Elm Rd', postcode: 'SE12 9XX' });
    const a = await startRecord(db, eng, { customerId: c.id, propertyId: p.id }, clock);
    const b = await startRecord(db, eng, { customerId: c.id, propertyId: p.id }, clock);
    await updateRecord(db, eng, b.id, (r) => {
      r.appliances = [done()];
      r.installation = { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' };
      r.warningNoticeIssued = 'no';
    });
    const sent = await startRecord(db, eng, { customerId: c.id, propertyId: p.id }, clock);
    await markSent(sent.id);
    const list = await unfinishedRecords(db, eng);
    expect(list.map((u) => u.id).sort()).toEqual([a.id, b.id].sort());
    expect(list.find((u) => u.id === a.id)).toMatchObject({ missing: 'Add an appliance', href: `/inbox/certificates/${a.id}/appliance/new`, who: 'Lena Landlord' });
    expect(list.find((u) => u.id === b.id)).toMatchObject({ missing: 'Sign it', href: `/inbox/certificates/${b.id}/sign` });
  });
  it('is empty with gas records off', async () => {
    const off = await insertEngineer(db, { settings: { features: { paperwork: true, certificates: false } } });
    expect(await unfinishedRecords(db, off)).toEqual([]);
  });
});
