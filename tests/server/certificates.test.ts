import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, type Db } from '@/db/client';
import type { Engineer } from '@/db/schema';
import { createFakeProviders, type Providers } from '@/providers';
import { fixedClock } from '@/domain/time';
import { demoBusinessDetails } from '@/domain/business';
import { FEATURES } from '@/domain/features';
import { blankAppliance, recordProblems, type Appliance } from '@/domain/gsr';
import { saveBusinessDetails } from '@/server/business';
import { CertificateError, correctRecord, getRecord, invoiceLinkFor, listRecords, nextDueByProperty, recordLinks, sendTenantCopy, startRecord, updateRecord } from '@/server/certificates';
import { simOutbox } from '@/db/schema';
import { addProperty, createCustomer } from '@/server/customers';
import { getNotice, listNotices, noticesForRecord, startNotice, updateNotice } from '@/server/notices';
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

describe('homeowner record and boiler service record', () => {
  const fillService = (id: string) => updateRecord(db, eng, id, (r) => {
    r.landlordName = 'Sam Customer'; r.propertyAddress = '9 Oak Rd';
    r.appliances = [{ ...blankAppliance(), location: 'Kitchen', type: 'Boiler', make: 'Demo', model: 'X1', co: '8', safeToUse: 'yes' }];
    r.service = { cleaned: 'yes', seals: 'yes', burner: 'yes', heatExchanger: 'yes', condensate: 'yes' };
    r.engineerSignature = [[[0.1, 0.2], [0.6, 0.5]]];
  }, { customerPhone: '+447700900321' });

  it('a homeowner record is a gas safety record without the landlord, numbered GSR', async () => {
    const d = await startRecord(db, eng, { kind: 'homeowner' }, clock);
    expect(d).toMatchObject({ type: 'gas_safety_record', number: 'GSR-0001' });
    await updateRecord(db, eng, d.id, (r) => { r.landlordName = 'Hana Homeowner'; r.propertyAddress = '2 Oak Rd'; }, { customerPhone: '+447700900321' });
    await fill(d.id);
    await updateRecord(db, eng, d.id, (x) => { x.appliances[0].landlordsAppliance = null; }); // not asked for a homeowner
    expect((await sendDocument(db, p, eng, d.id, 'sms', clock)).ok).toBe(true);
    const doc = (await getDocument(db, eng.id, d.id))!;
    expect(await documentPdf(db, eng.id, doc)).toBeTruthy();
  });

  it('a boiler service record is its own SVC sequence, sends, and can be corrected', async () => {
    const d = await startRecord(db, eng, { kind: 'service' }, clock);
    expect(d).toMatchObject({ type: 'service_record', number: 'SVC-0001' });
    expect((await sendDocument(db, p, eng, d.id, 'sms', clock)).error).toMatch(/isn’t finished/);
    await fillService(d.id);
    expect((await sendDocument(db, p, eng, d.id, 'sms', clock)).ok).toBe(true);
    await expect(updateRecord(db, eng, d.id, (r) => { r.landlordName = 'X'; })).rejects.toBeInstanceOf(CertificateError);
    const v2 = await correctRecord(db, eng, d.id, clock);
    expect(v2).toMatchObject({ type: 'service_record', number: 'SVC-0002' });
    expect((await getRecord(db, eng.id, v2.id))!.record).toMatchObject({ kind: 'service', replaces: 'SVC-0001', engineerSignature: null });
    expect((await listRecords(db, eng.id)).map((x) => x.number).sort()).toEqual(['SVC-0001', 'SVC-0002']);
  });

  it('next year’s service from the same property copies the boiler only, and ignores landlord records there', async () => {
    const c = await createCustomer(db, eng, { name: 'Sam Customer' });
    const prop = await addProperty(db, eng, c.id, { address: '9 Oak Rd' });
    const a = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id, kind: 'service' }, clock);
    await fillService(a.id);
    const b = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id, kind: 'service' }, clock);
    const { record } = (await getRecord(db, eng.id, b.id))!;
    expect(record.appliances[0]).toMatchObject({ make: 'Demo', co: '', safeToUse: null });
    expect(record.service).toEqual({ cleaned: null, seals: null, burner: null, heatExchanger: null, condensate: null });
  });

  it('does nothing when the flag is off', async () => {
    const off = await make({ paperwork: true, certificates: false });
    await expect(startRecord(db, off, { kind: 'service' }, clock)).rejects.toBeInstanceOf(CertificateError);
  });
});

describe('gas warning notice', () => {
  const sign = [[[0.1, 0.2], [0.6, 0.5]]] as [number, number][][];
  const unsafeRecord = async () => {
    const d = await startRecord(db, eng, {}, clock);
    await updateRecord(db, eng, d.id, (r) => { r.landlordName = 'Lena'; r.propertyAddress = '4 Elm Rd'; r.appliances = [{ ...done(), safeToUse: 'no', defects: 'Flue leaking' }]; }, { customerPhone: '+447700900321' });
    return d;
  };

  it('starts from an unsafe appliance with what we already know, and links back to the record', async () => {
    const rec = await unsafeRecord();
    const n = await startNotice(db, eng, { recordId: rec.id, applianceIndex: 0 }, clock);
    expect(n.number).toBe('WN-0001');
    const { notice } = (await getNotice(db, eng.id, n.id))!;
    expect(notice).toMatchObject({ classification: null, customerName: 'Lena', propertyAddress: '4 Elm Rd', location: 'Kitchen', appliance: 'Boiler Demo X1', whatsWrong: 'Flue leaking', recordNumber: 'GSR-0001', permissionRefused: null, action: null });
    expect((await noticesForRecord(db, eng.id, rec.id)).map((x) => x.doc.id)).toEqual([n.id]);
    expect(n.customerPhone).toBe('+447700900321');
  });

  it('works on its own, can’t be sent until finished, then sends and renders a PDF; sent can’t be edited', async () => {
    const n = await startNotice(db, eng, {}, clock);
    expect((await sendDocument(db, p, eng, n.id, 'sms', clock)).error).toMatch(/isn’t finished/);
    await updateNotice(db, eng, n.id, (x) => {
      Object.assign(x, { classification: 'ID', customerName: 'Sam', propertyAddress: '9 Oak Rd', appliance: 'Gas fire', whatsWrong: 'CO spillage', action: 'disconnected', permissionRefused: true, riddor: true, engineerSignature: sign });
    }, { customerPhone: '+447700900123' });
    expect((await sendDocument(db, p, eng, n.id, 'sms', clock)).ok).toBe(true);
    const pdf = await documentPdf(db, eng.id, (await getDocument(db, eng.id, n.id))!);
    expect(Buffer.from(pdf!.subarray(0, 5)).toString()).toBe('%PDF-');
    await expect(updateNotice(db, eng, n.id, (x) => { x.whatsWrong = 'x'; })).rejects.toBeInstanceOf(CertificateError);
  });

  it('forgets the RIDDOR box unless it is Immediately Dangerous', async () => {
    const n = await startNotice(db, eng, {}, clock);
    const x = await updateNotice(db, eng, n.id, (y) => { y.classification = 'AR'; y.riddor = true; });
    expect(x.riddor).toBe(false);
  });

  it('does nothing with the flag off, and other engineers can’t see it', async () => {
    const off = await make({ paperwork: true, certificates: false });
    await expect(startNotice(db, off, {}, clock)).rejects.toBeInstanceOf(CertificateError);
    const n = await startNotice(db, eng, {}, clock);
    const other = await make({ paperwork: true, certificates: true });
    expect(await getNotice(db, other.id, n.id)).toBeNull();
    expect(await listNotices(db, other.id)).toHaveLength(0);
  });
});

describe('records that fit the trade (C8)', () => {
  const landlordWithFlat = async () => {
    const c = await createCustomer(db, eng, { kind: 'landlord', firstName: 'Lena', surname: 'Landlord', phone: '07700 900321', billingAddress: '1 High St', billingTown: 'London', billingPostcode: 'SE12 8AA' });
    const prop = await addProperty(db, eng, c.id, { address: '4 Elm Rd', line2: 'Flat A', postcode: 'SE12 9XX', rented: true, tenantName: 'Tom Tenant', tenantPhone: '07700 900322' });
    return { c, prop };
  };
  it('a record started from a property remembers it, with the tenant and the address boxes', async () => {
    const { c, prop } = await landlordWithFlat();
    const d = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id }, clock);
    expect(recordLinks(d)).toEqual({ customerId: c.id, propertyId: prop.id });
    const { record } = (await getRecord(db, eng.id, d.id))!;
    expect(record).toMatchObject({
      landlordAddress: '1 High St, London, SE12 8AA', propertyAddress: '4 Elm Rd, Flat A, SE12 9XX', tenantName: 'Tom Tenant', tenantPhone: '+447700900322',
      propertyAddressParts: { line1: '4 Elm Rd', line2: 'Flat A', town: null, postcode: 'SE12 9XX' },
    });
    const v2 = await (async () => { await fill(d.id); await sendDocument(db, p, eng, d.id, 'sms', clock); return correctRecord(db, eng, d.id, clock); })();
    expect(recordLinks(v2)).toEqual({ customerId: c.id, propertyId: prop.id });
  });
  it('a letting agent’s record prints the landlord they act for', async () => {
    const a = await createCustomer(db, eng, { kind: 'agent', companyName: 'Demo Lettings', landlordName: 'Lena Landlord', billingAddress: '3 High St' });
    const prop = await addProperty(db, eng, a.id, { address: '4 Elm Rd', rented: true });
    const { record } = (await getRecord(db, eng.id, (await startRecord(db, eng, { customerId: a.id, propertyId: prop.id }, clock)).id))!;
    expect(record).toMatchObject({ landlordName: 'Demo Lettings', ownerName: 'Lena Landlord' });
  });
  it('shows when each property’s next record is due, from the newest sent record', async () => {
    const { c, prop } = await landlordWithFlat();
    const d = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id }, clock);
    expect((await nextDueByProperty(db, eng.id)).get(prop.id)).toBeUndefined(); // drafts don't count
    await fill(d.id);
    await sendDocument(db, p, eng, d.id, 'sms', clock);
    expect((await nextDueByProperty(db, eng.id)).get(prop.id)).toBe('2027-12-02');
  });
  it('texts the tenant a copy too, once the record is sent', async () => {
    const { c, prop } = await landlordWithFlat();
    const d = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id }, clock);
    await fill(d.id);
    expect((await sendTenantCopy(db, p, eng, d.id)).ok).toBe(false); // not sent yet
    await sendDocument(db, p, eng, d.id, 'sms', clock);
    expect(await sendTenantCopy(db, p, eng, d.id)).toEqual({ ok: true });
    const out = (await db.select().from(simOutbox)).map((r) => r.payload as { to: string; body: string });
    const toTenant = out.filter((m) => m.to === '+447700900322');
    expect(toTenant).toHaveLength(1);
    expect(toTenant[0].body).toMatch(/gas safety record for 4 Elm Rd, Flat A, SE12 9XX.*\/d\//);
  });
  it('no tenant mobile, no tenant text', async () => {
    const d = await startRecord(db, eng, {}, clock);
    await updateRecord(db, eng, d.id, (r) => { r.landlordName = 'Lena'; r.landlordAddress = '1 High St'; r.propertyAddress = '4 Elm Rd'; }, { customerPhone: '+447700900321' });
    await fill(d.id);
    await sendDocument(db, p, eng, d.id, 'sms', clock);
    expect((await sendTenantCopy(db, p, eng, d.id)).error).toMatch(/tenant’s mobile/);
  });
  it('“Turn into invoice” pre-fills the customer, property and a certificate line', async () => {
    const { c, prop } = await landlordWithFlat();
    const d = await startRecord(db, eng, { customerId: c.id, propertyId: prop.id }, clock);
    expect(invoiceLinkFor(d)).toBe(`/inbox/invoices/new?customer=${c.id}&property=${prop.id}&line=${encodeURIComponent('Landlord gas safety record')}`);
    const loose = await startRecord(db, eng, { kind: 'service' }, clock);
    expect(invoiceLinkFor(loose)).toBe(`/inbox/invoices/new?line=${encodeURIComponent('Boiler service record')}`);
  });
});
