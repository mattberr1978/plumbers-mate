import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { FEATURES } from '@/domain/features';
import { blankAppliance, recordProblems, type Appliance } from '@/domain/gsr';
import { saveBusinessDetails } from '@/server/business';
import { CertificateError, correctRecord, getRecord, listRecords, startRecord, updateRecord } from '@/server/certificates';
import { addProperty, createCustomer } from '@/server/customers';
import { documentPdf, getDocument, sendDocument } from '@/server/documents';
import { insertEngineer } from '../helpers';

const clock = fixedClock('2026-12-02T10:00:00Z');
let db: Db; let p: Providers; let eng: Engineer;
const make = (flags: Record<string, boolean>) => insertEngineer(db, { settings: { features: flags } });
const done = (): Appliance => ({ ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1', flueType: 'Room sealed', pressureMbar: '20', landlordsAppliance: 'yes', inspected: 'yes', safetyDeviceCorrect: 'yes', ventilationSatisfactory: 'yes', flueVisual: 'pass', flueFlow: 'pass', serviced: 'no', safeToUse: 'yes' });
const fill = (id: string) => updateRecord(db, eng, id, (r) => {
  r.appliances = [done()];
  r.installation = { tightness: 'pass', emergencyValveAccessible: 'yes', bonding: 'yes', pipeworkVisualOk: 'yes', coAlarm: 'yes' };
  r.warningNoticeIssued = 'no'; r.engineerSignature = [[[0.1, 0.2], [0.6, 0.5], [0.9, 0.3]]];
});
beforeEach(async () => {
  db = await createTestDb(); p = createFakeProviders(db);
  eng = await make({ paperwork: true, certificates: true });
  await saveBusinessDetails(db, eng.id, demoBusinessDetails());
});

it('is a feature, on in the demo and off for real engineers', () => { expect(FEATURES.certificates).toMatchObject({ demo: true, live: false }); });

it('does nothing when the flag is off', async () => {
  const off = await make({ paperwork: true, certificates: false });
  await expect(startRecord(db, off, {}, clock)).rejects.toBeInstanceOf(CertificateError);
});

describe('landlord gas safety record', () => {
  it('starts from a property, with today’s date and nothing answered', async () => {
    const c = await createCustomer(db, eng, { name: 'Lena Landlord', phone: '07700 900321', billingAddress: '1 High St', billingPostcode: 'SE12 8AA' });
    const prop = await addProperty(db, eng, c.id, { address: '4 Elm Rd, Flat A', postcode: 'SE12 9XX', rented: true });
    const d = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id }, clock);
    expect(d.number).toBe('GSR-0001');
    const { record } = (await getRecord(db, eng.id, d.id))!;
    expect(record).toMatchObject({ landlordName: 'Lena Landlord', landlordAddress: '1 High St, SE12 8AA', propertyAddress: '4 Elm Rd, Flat A, SE12 9XX', checkDate: '2026-12-02', appliances: [], warningNoticeIssued: null });
    expect(d).toMatchObject({ customerName: 'Lena Landlord', customerPhone: '+447700900321' });
  });

  it('can’t be sent until it is finished, then sends the private link and renders a PDF', async () => {
    const d = await startRecord(db, eng, {}, clock);
    expect((await sendDocument(db, p, eng, d.id, 'sms', clock)).ok).toBe(false);
    await updateRecord(db, eng, d.id, (r) => { r.landlordName = 'Lena Landlord'; r.landlordAddress = '1 High St'; r.propertyAddress = '4 Elm Rd'; }, { customerPhone: '+447700900321' });
    expect((await sendDocument(db, p, eng, d.id, 'sms', clock)).error).toMatch(/isn’t finished/);
    const r = await fill(d.id);
    expect(recordProblems(r)).toEqual([]);
    expect((await sendDocument(db, p, eng, d.id, 'sms', clock)).ok).toBe(true);
    const pdf = await documentPdf(db, eng.id, (await getDocument(db, eng.id, d.id))!);
    expect(Buffer.from(pdf!.subarray(0, 5)).toString()).toBe('%PDF-');
  });

  it('can’t be edited after sending; “Correct it” makes a new version that points at the old', async () => {
    const d = await startRecord(db, eng, {}, clock);
    await updateRecord(db, eng, d.id, (r) => { r.landlordName = 'Lena'; r.landlordAddress = '1 High St'; r.propertyAddress = '4 Elm Rd'; }, { customerPhone: '+447700900321' });
    await fill(d.id);
    await sendDocument(db, p, eng, d.id, 'sms', clock);
    await expect(updateRecord(db, eng, d.id, (r) => { r.landlordName = 'Changed'; })).rejects.toBeInstanceOf(CertificateError);
    const v2 = await correctRecord(db, eng, d.id, clock);
    expect(v2.number).toBe('GSR-0002');
    const { record } = (await getRecord(db, eng.id, v2.id))!;
    expect(record).toMatchObject({ replaces: 'GSR-0001', landlordName: 'Lena', engineerSignature: null });
    expect((await getRecord(db, eng.id, d.id))!.record.landlordName).toBe('Lena');
    expect(await listRecords(db, eng.id)).toHaveLength(2);
    await expect(correctRecord(db, eng, v2.id, clock)).rejects.toBeInstanceOf(CertificateError); // still a draft
  });

  it('next year’s record from the same property copies appliances, not results', async () => {
    const c = await createCustomer(db, eng, { name: 'Lena Landlord' });
    const prop = await addProperty(db, eng, c.id, { address: '4 Elm Rd, Flat A', postcode: 'SE12 9XX' });
    const a = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id }, clock);
    await fill(a.id);
    const b = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id }, clock);
    const { record } = (await getRecord(db, eng.id, b.id))!;
    expect(record.appliances).toHaveLength(1);
    expect(record.appliances[0]).toMatchObject({ location: 'Kitchen', make: 'Demo', safeToUse: null, flueFlow: null });
  });

  it('one engineer can’t see another’s records', async () => {
    const d = await startRecord(db, eng, {}, clock);
    const other = await make({ paperwork: true, certificates: true });
    expect(await getRecord(db, other.id, d.id)).toBeNull();
    expect(await listRecords(db, other.id)).toHaveLength(0);
  });
});
