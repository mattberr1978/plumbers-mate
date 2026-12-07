import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { documents, type Document, type Engineer } from '@/db/schema';
import type { Clock } from '@/domain/time';
import { londonDate } from '@/domain/time';
import { blankNotice, noticeFromContent, type WarningNotice } from '@/domain/warning';
import { getBusinessDetails } from './business';
import { CertificateError, getRecord, mustBeOn } from './certificates';
import { createDocument, getDocument } from './documents';

const TYPE = 'warning_notice';

export async function listNotices(db: Db, engId: string): Promise<Document[]> {
  return withTenant(db, engId, (tx) => tx.select().from(documents).where(eq(documents.type, TYPE)).orderBy(desc(documents.createdAt)));
}

export async function getNotice(db: Db, engId: string, id: string): Promise<{ doc: Document; notice: WarningNotice } | null> {
  const doc = await getDocument(db, engId, id);
  const notice = doc && doc.type === TYPE ? noticeFromContent(doc.content) : null;
  return doc && notice ? { doc, notice } : null;
}

/** The warning notices that came from one gas safety record (so the record can link to them). */
export async function noticesForRecord(db: Db, engId: string, recordId: string): Promise<{ doc: Document; notice: WarningNotice }[]> {
  const all = await listNotices(db, engId);
  return all.flatMap((doc) => { const notice = noticeFromContent(doc.content); return notice && notice.recordId === recordId && doc.status !== 'void' ? [{ doc, notice }] : []; });
}

/** Start a new draft notice – on its own, or from an unsafe appliance on a gas safety record (fills in what we already know). */
export async function startNotice(db: Db, eng: Engineer, input: { recordId?: string; applianceIndex?: number; prefill?: Partial<Pick<WarningNotice, 'customerName' | 'propertyAddress' | 'location' | 'appliance' | 'whatsWrong'>>; phone?: string | null }, clock: Clock): Promise<Document> {
  mustBeOn(eng);
  // Z2: what the fault finder found (it was unsafe) – filled in, Gary checks and finishes it.
  const notice = { ...blankNotice(londonDate(clock.now())), ...input.prefill };
  let phone: string | null = input.phone ?? null, email: string | null = null;
  if (input.recordId) {
    const found = await getRecord(db, eng.id, input.recordId);
    if (!found) throw new CertificateError('Record not found');
    const { doc, record } = found;
    notice.recordId = doc.id; notice.recordNumber = doc.number;
    notice.customerName = record.landlordName; notice.propertyAddress = record.propertyAddress;
    phone = doc.customerPhone; email = doc.customerEmail;
    const a = input.applianceIndex === undefined ? undefined : record.appliances[input.applianceIndex];
    if (a) {
      notice.location = a.location; notice.appliance = [a.type, a.make, a.model].filter(Boolean).join(' ');
      notice.whatsWrong = a.defects;
    }
  }
  const biz = await getBusinessDetails(db, eng.id);
  if (biz) notice.engineerName = biz.engineerName;
  return createDocument(db, eng, { type: TYPE, customerName: notice.customerName || 'To fill in', customerPhone: phone, customerEmail: email, propertyAddress: notice.propertyAddress || null, content: { notice } }, clock);
}

/** Change a draft notice. Once sent it can't be edited – cancel it and issue a new one. */
export async function updateNotice(db: Db, eng: Engineer, id: string, change: (n: WarningNotice) => void, extra?: { customerPhone?: string | null; customerEmail?: string | null }): Promise<WarningNotice> {
  mustBeOn(eng);
  const found = await getNotice(db, eng.id, id);
  if (!found) throw new CertificateError('Warning notice not found');
  if (found.doc.status !== 'draft') throw new CertificateError('This notice has been sent, so it can’t be changed. Cancel it and issue a new one.');
  const notice = structuredClone(found.notice);
  change(notice);
  if (notice.classification !== 'ID') notice.riddor = false;
  const biz = await getBusinessDetails(db, eng.id);
  if (biz) notice.engineerName = biz.engineerName;
  await withTenant(db, eng.id, (tx) => tx.update(documents).set({
    content: { ...found.doc.content, notice },
    customerName: notice.customerName.trim() || found.doc.customerName,
    propertyAddress: notice.propertyAddress.trim() || null,
    ...(extra?.customerPhone !== undefined ? { customerPhone: extra.customerPhone } : {}),
    ...(extra?.customerEmail !== undefined ? { customerEmail: extra.customerEmail } : {}),
  }).where(and(eq(documents.id, id), eq(documents.status, 'draft'))));
  return notice;
}
