import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { documents, type Document, type Engineer } from '@/db/schema';
import { KIND_LABEL, blankAppliance, blankRecord, blankService, copyForNextYear, dueDate, gsrFromContent, kindOf, type Appliance, type GasSafetyRecord, type RecordKind } from '@/domain/gsr';
import { normalisePhone } from '@/domain/phone';
import type { Providers } from '@/providers';
import type { Clock } from '@/domain/time';
import { londonDate } from '@/domain/time';
import type { DocumentType } from '@/domain/documents';
import { getBusinessDetails } from './business';
import { billingAddress, getCustomer, listProperties, propertyAddress } from './customers';
import { createDocument, getDocument, shareUrl } from './documents';
import { isOptedOut, recordOutbound } from './enquiries';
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
export async function startRecord(db: Db, eng: Engineer, input: { customerId?: string; propertyId?: string; kind?: RecordKind; appliance?: Pick<Appliance, 'make' | 'model' | 'defects' | 'remedial'> }, clock: Clock): Promise<Document> {
  mustBeOn(eng);
  const today = londonDate(clock.now());
  const kind: RecordKind = input.kind ?? 'landlord';
  let record = blankRecord(today);
  if (kind !== 'landlord') record.kind = kind;
  if (kind === 'service') record.service = blankService();
  let name = '', phone: string | null = null, email: string | null = null;
  const links: RecordLinks = {};
  if (input.customerId) {
    const c = await getCustomer(db, eng.id, input.customerId);
    if (!c) throw new CertificateError('Customer not found');
    name = c.name; phone = c.phone; email = c.email;
    links.customerId = c.id;
    record.landlordName = c.name;
    record.landlordAddress = billingAddress(c);
    record.landlordAddressParts = { line1: c.billingAddress, line2: c.billingLine2, town: c.billingTown, postcode: c.billingPostcode };
    if (c.kind === 'agent' && c.landlordName) record.ownerName = c.landlordName;
    const p = input.propertyId ? (await listProperties(db, eng.id, c.id)).find((x) => x.id === input.propertyId) : undefined;
    if (input.propertyId && !p) throw new CertificateError('Property not found');
    if (p) {
      links.propertyId = p.id;
      record.propertyAddress = propertyAddress(p);
      const before = (await listRecords(db, eng.id)).map((d) => gsrFromContent(d.content)).find((r) => r && kindOf(r) === kind && r.propertyAddress === record.propertyAddress);
      if (before) record = { ...copyForNextYear(before, today), landlordName: record.landlordName, landlordAddress: record.landlordAddress, landlordAddressParts: record.landlordAddressParts, ownerName: record.ownerName };
      record.propertyAddressParts = { line1: p.address, line2: p.line2, town: p.town, postcode: p.postcode };
      if (kind === 'landlord') { record.tenantName = p.tenantName ?? undefined; record.tenantPhone = p.tenantPhone ?? undefined; }
    }
  }
  // Z2: the fault finder's appliance, defects and remedial work go on the first appliance (or a new one).
  if (input.appliance) {
    const a = record.appliances[0] ?? blankAppliance();
    record.appliances[0] = { ...a, make: a.make || input.appliance.make, model: a.model || input.appliance.model, defects: input.appliance.defects, remedial: input.appliance.remedial };
  }
  return createDocument(db, eng, { type: typeFor(kind), customerName: name || 'To fill in', customerPhone: phone, customerEmail: email, propertyAddress: record.propertyAddress || null, content: { record, ...links } }, clock);
}

/** oneDay: a record started from a contractor's job carries whose job it was, so lists can tag it Contract. */
export interface ContractMark { name: string; ref: string | null; stopId: string }
export function contractOf(d: Pick<Document, 'content'>): ContractMark | null {
  const c = (d.content as { contract?: ContractMark }).contract;
  return c && typeof c.name === 'string' && typeof c.stopId === 'string' ? c : null;
}

/** The record already started from this contract job, if any – so "Start the record" opens it instead of making two. */
export async function recordForStop(db: Db, engId: string, stopId: string): Promise<Document | null> {
  return (await listRecords(db, engId)).find((d) => contractOf(d)?.stopId === stopId) ?? null;
}

/**
 * oneDay: one tap from a contract job to its gas safety (or service) record, filled with the address and job number.
 * The tenant's name is never on a contractor's job, so it isn't on the record either; the landlord is left to fill in.
 */
export async function startContractRecord(db: Db, eng: Engineer, input: { stopId: string; address: string; postcode: string | null; ref: string | null; contractName: string; kind: RecordKind }, clock: Clock): Promise<Document> {
  mustBeOn(eng);
  const already = await recordForStop(db, eng.id, input.stopId);
  if (already) return already;
  const today = londonDate(clock.now());
  const record = blankRecord(today);
  if (input.kind !== 'landlord') record.kind = input.kind;
  if (input.kind === 'service') record.service = blankService();
  record.propertyAddress = input.postcode && !input.address.toUpperCase().includes(input.postcode.toUpperCase()) ? `${input.address}, ${input.postcode}` : input.address;
  const contract: ContractMark = { name: input.contractName, ref: input.ref, stopId: input.stopId };
  return createDocument(db, eng, { type: typeFor(input.kind), customerName: input.contractName || 'Contract job', propertyAddress: record.propertyAddress, content: { record, contract } }, clock);
}

export interface RecordLinks { customerId?: string; propertyId?: string }
/** The saved customer and property a record was started from (older records have none). */
export function recordLinks(d: Document): RecordLinks {
  const c = d.content as RecordLinks;
  return { ...(typeof c.customerId === 'string' ? { customerId: c.customerId } : {}), ...(typeof c.propertyId === 'string' ? { propertyId: c.propertyId } : {}) };
}

/** Each property's next record due date, from the newest sent record started from it. */
export async function nextDueByProperty(db: Db, engId: string): Promise<Map<string, string>> {
  const out = new Map<string, { check: string; due: string }>();
  for (const d of await listRecords(db, engId)) {
    const { propertyId } = recordLinks(d);
    const r = gsrFromContent(d.content);
    if (!propertyId || !r || (d.status !== 'sent' && d.status !== 'paid')) continue;
    const due = dueDate(r);
    const seen = out.get(propertyId);
    if (due && (!seen || r.checkDate > seen.check)) out.set(propertyId, { check: r.checkDate, due });
  }
  return new Map([...out].map(([k, v]) => [k, v.due]));
}

/** Tenants must have a copy within 28 days: text them the same private link. Only after the record has been sent. */
export async function sendTenantCopy(db: Db, p: Providers, eng: Engineer, id: string): Promise<{ ok: boolean; error?: string }> {
  mustBeOn(eng);
  const found = await getRecord(db, eng.id, id);
  if (!found) throw new CertificateError('Record not found');
  const { doc, record } = found;
  if (!doc.shareToken || (doc.status !== 'sent' && doc.status !== 'paid')) return { ok: false, error: 'Send the record first' };
  const to = record.tenantPhone ? normalisePhone(record.tenantPhone) ?? record.tenantPhone : null;
  if (!to) return { ok: false, error: 'Add the tenant’s mobile to text them a copy' };
  if (await isOptedOut(db, eng.id, to)) return { ok: false, error: 'The tenant has asked not to get texts' };
  const body = `${eng.businessName}: a copy of the gas safety record for ${record.propertyAddress} is here: ${shareUrl(doc.shareToken)}`;
  try {
    const { sid } = await p.messenger.send({ from: eng.businessNumber, to, body });
    await recordOutbound(db, eng, null, 'document', to, body, sid);
  } catch (e) {
    console.error('Texting the tenant failed:', (e as Error).message);
    return { ok: false, error: 'The tenant’s copy didn’t send. Please try again.' };
  }
  return { ok: true };
}

/** "Turn into invoice": the new invoice page with the customer, property and a certificate line filled in (no price). */
export function invoiceLinkFor(d: Document): string {
  const { customerId, propertyId } = recordLinks(d);
  const r = gsrFromContent(d.content);
  const q = new URLSearchParams();
  if (customerId) q.set('customer', customerId);
  if (customerId && propertyId) q.set('property', propertyId);
  q.set('line', r ? KIND_LABEL[kindOf(r)] : 'Gas safety record');
  return `/inbox/invoices/new?${q.toString().replace(/\+/g, '%20')}`;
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
  return createDocument(db, eng, { type: found.doc.type as DocumentType, customerName: found.doc.customerName, customerPhone: found.doc.customerPhone, customerEmail: found.doc.customerEmail, propertyAddress: found.doc.propertyAddress, content: { record, ...recordLinks(found.doc) } }, clock);
}
