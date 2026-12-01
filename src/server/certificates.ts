import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { documents, type Document, type Engineer } from '@/db/schema';
import { blankRecord, blankService, copyForNextYear, gsrFromContent, kindOf, type GasSafetyRecord, type RecordKind } from '@/domain/gsr';
import type { Clock } from '@/domain/time';
import { londonDate } from '@/domain/time';
import type { DocumentType } from '@/domain/documents';
import { getBusinessDetails } from './business';
import { getCustomer, listProperties } from './customers';
import { createDocument, getDocument } from './documents';
import { isFeatureOn } from './features';

export class CertificateError extends Error {}

export function mustBeOn(eng: Engineer) {
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) throw new CertificateError('Gas certificates are switched off');
}

const TYPES = ['gas_safety_record', 'service_record'];
const typeFor = (kind: RecordKind) => (kind === 'service' ? 'service_record' : 'gas_safety_record');

export async function listRecords(db: Db, engId: string): Promise<Document[]> {
  return withTenant(db, engId, (tx) => tx.select().from(documents).where(inArray(documents.type, TYPES)).orderBy(desc(documents.createdAt)));
}

export async function getRecord(db: Db, engId: string, id: string): Promise<{ doc: Document; record: GasSafetyRecord } | null> {
  const doc = await getDocument(db, engId, id);
  const record = doc && TYPES.includes(doc.type) ? gsrFromContent(doc.content) : null;
  return doc && record ? { doc, record } : null;
}

/**
 * Start a new draft record. From a saved property it fills in the landlord and address, and – if that property had
 * a record before – copies last time's appliances and locations (never the results).
 */
export async function startRecord(db: Db, eng: Engineer, input: { customerId?: string; propertyId?: string; kind?: RecordKind }, clock: Clock): Promise<Document> {
  mustBeOn(eng);
  const today = londonDate(clock.now());
  const kind: RecordKind = input.kind ?? 'landlord';
  let record = blankRecord(today);
  if (kind !== 'landlord') record.kind = kind;
  if (kind === 'service') record.service = blankService();
  let name = '', phone: string | null = null, email: string | null = null;
  if (input.customerId) {
    const c = await getCustomer(db, eng.id, input.customerId);
    if (!c) throw new CertificateError('Customer not found');
    name = c.name; phone = c.phone; email = c.email;
    record.landlordName = c.name;
    record.landlordAddress = [c.billingAddress, c.billingPostcode].filter(Boolean).join(', ');
    const p = input.propertyId ? (await listProperties(db, eng.id, c.id)).find((x) => x.id === input.propertyId) : undefined;
    if (input.propertyId && !p) throw new CertificateError('Property not found');
    if (p) {
      record.propertyAddress = [p.address, p.postcode].filter(Boolean).join(', ');
      const before = (await listRecords(db, eng.id)).map((d) => gsrFromContent(d.content)).find((r) => r && kindOf(r) === kind && r.propertyAddress === record.propertyAddress);
      if (before) record = { ...copyForNextYear(before, today), landlordName: record.landlordName, landlordAddress: record.landlordAddress };
    }
  }
  return createDocument(db, eng, { type: typeFor(kind), customerName: name || 'To fill in', customerPhone: phone, customerEmail: email, propertyAddress: record.propertyAddress || null, content: { record } }, clock);
}

/** Change a draft. Once a record is sent (or cancelled) it can't be edited – only corrected as a new version. */
export async function updateRecord(db: Db, eng: Engineer, id: string, change: (r: GasSafetyRecord) => void, extra?: { customerPhone?: string | null; customerEmail?: string | null }): Promise<GasSafetyRecord> {
  mustBeOn(eng);
  const found = await getRecord(db, eng.id, id);
  if (!found) throw new CertificateError('Record not found');
  if (found.doc.status !== 'draft') throw new CertificateError('This record has been sent, so it can’t be changed. Use “Correct it” to make a new version.');
  const record = structuredClone(found.record);
  change(record);
  const biz = await getBusinessDetails(db, eng.id);
  if (biz) record.engineerName = biz.engineerName;
  await withTenant(db, eng.id, (tx) => tx.update(documents).set({
    content: { ...found.doc.content, record },
    customerName: record.landlordName.trim() || found.doc.customerName,
    propertyAddress: record.propertyAddress.trim() || null,
    ...(extra?.customerPhone !== undefined ? { customerPhone: extra.customerPhone } : {}),
    ...(extra?.customerEmail !== undefined ? { customerEmail: extra.customerEmail } : {}),
  }).where(and(eq(documents.id, id), eq(documents.status, 'draft'))));
  return record;
}

/** "Correct it": a new draft with the same answers, referencing the old record. The old one is kept as it was sent. */
export async function correctRecord(db: Db, eng: Engineer, id: string, clock: Clock): Promise<Document> {
  mustBeOn(eng);
  const found = await getRecord(db, eng.id, id);
  if (!found) throw new CertificateError('Record not found');
  if (found.doc.status === 'draft') throw new CertificateError('This record hasn’t been sent yet – just edit it');
  const record = structuredClone(found.record);
  record.replaces = found.doc.number;
  record.engineerSignature = null;
  record.customerSignature = null;
  record.checkDate = record.checkDate || londonDate(clock.now());
  return createDocument(db, eng, { type: found.doc.type as DocumentType, customerName: found.doc.customerName, customerPhone: found.doc.customerPhone, customerEmail: found.doc.customerEmail, propertyAddress: found.doc.propertyAddress, content: { record } }, clock);
}
