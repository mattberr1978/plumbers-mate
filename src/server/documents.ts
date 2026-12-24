import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TextHeldBack } from '@/providers/twilio/guard';
import { isDemo } from './demo';
import { and, desc, eq, like } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { businessDetails, documents, engineers, type Document, type Engineer } from '@/db/schema';
import { config } from '@/config';
import { DEFAULT_BUSINESS } from '@/domain/business';
import { DOCUMENT_TYPES, KEEP_YEARS, documentNumber, highestNumber, type DocumentType } from '@/domain/documents';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { renderDocumentPdf, type PdfDocument } from '@/lib/pdf/template';
import { renderGsrPdf } from '@/lib/pdf/gsr';
import type { BusinessDetails } from '@/domain/business';
import type { LinkedNotice } from '@/domain/gsr';
import { renderInvoicePdf } from '@/lib/pdf/invoice';
import type { InvoiceContent } from '@/domain/invoices';
import { KIND_LABEL, kindOf, gsrFromContent, recordProblems, recordSections } from '@/domain/gsr';
import { noticeFromContent, noticeProblems, noticeSections } from '@/domain/warning';
import { isFeatureOn } from './features';
import { findEngineerById, isOptedOut, recordOutbound } from './enquiries';
import { getBusinessDetails } from './business';
import { setDueOnSend } from './invoices';

export class DocumentError extends Error {}

export interface NewDocument {
  type: DocumentType;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  propertyAddress?: string | null;
  content?: Record<string, unknown>;
  /** Never go below this number (e.g. to carry on from another system's invoice numbers). */
  minNumber?: number;
  /** Use this prefix instead of the type's own (invoices, I3). Numbers carry on across every prefix of the type. */
  prefix?: string;
}

function mustBeOn(eng: Engineer) {
  if (!isFeatureOn(eng, 'paperwork')) throw new DocumentError('Documents are switched off');
}

/** Create a document with the next number in its sequence (GSR-0001, INV-0001, …). Starts as a draft. */
export async function createDocument(db: Db, eng: Engineer, input: NewDocument, clock: Clock): Promise<Document> {
  mustBeOn(eng);
  const def = DOCUMENT_TYPES[input.type];
  if (!def) throw new DocumentError('Unknown document type');
  if (!input.customerName.trim()) throw new DocumentError('Add the customer’s name');
  const now = clock.now();
  const keepUntil = new Date(now);
  keepUntil.setFullYear(keepUntil.getFullYear() + KEEP_YEARS);
  return withTenant(db, eng.id, async (tx) => {
    const used = await tx.select({ n: documents.number }).from(documents).where(input.prefix ? eq(documents.type, input.type) : and(eq(documents.type, input.type), like(documents.number, `${def.prefix}-%`)));
    const [row] = await tx.insert(documents).values({
      engineerId: eng.id,
      type: input.type,
      number: documentNumber(input.prefix ?? def.prefix, Math.max(highestNumber(used.map((u) => u.n)) + 1, input.minNumber ?? 0)),
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone ?? null,
      customerEmail: input.customerEmail?.trim() || null,
      propertyAddress: input.propertyAddress ?? null,
      content: input.content ?? {},
      createdAt: now,
      keepUntil,
    }).returning();
    return row;
  });
}

export async function listDocuments(db: Db, engId: string): Promise<Document[]> {
  return withTenant(db, engId, (tx) => tx.select().from(documents).orderBy(desc(documents.createdAt)));
}

export async function getDocument(db: Db, engId: string, id: string): Promise<Document | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await withTenant(db, engId, (tx) => tx.select().from(documents).where(eq(documents.id, id)));
  return row ?? null;
}

export const shareUrl = (token: string) => `${config().APP_URL}/d/${token}`;

const isRecordType = (t: string) => t === 'gas_safety_record' || t === 'service_record';

/** Turn a stored document into what the PDF template prints. Content sections come from the certificate/invoice jobs. */
function toPdfDocument(d: Document): PdfDocument {
  const c = d.content as { sections?: PdfDocument['sections']; showBank?: boolean };
  const gsr = isRecordType(d.type) ? gsrFromContent(d.content) : null;
  if (gsr) {
    const sig = (label: string, strokes: [number, number][][] | null, name?: string) => (strokes ? [{ label, name, strokes }] : []);
    return { type: d.type, title: KIND_LABEL[kindOf(gsr)], number: d.number, createdAt: d.createdAt, status: d.status, customerName: gsr.landlordName, propertyAddress: gsr.propertyAddress, sections: recordSections(gsr), signatures: [...sig('Engineer', gsr.engineerSignature, gsr.engineerName), ...sig('Customer (optional)', gsr.customerSignature)] };
  }
  const wn = d.type === 'warning_notice' ? noticeFromContent(d.content) : null;
  if (wn) {
    const sig = (label: string, strokes: [number, number][][] | null, name?: string) => (strokes ? [{ label, name, strokes }] : []);
    return { type: d.type, number: d.number, createdAt: d.createdAt, status: d.status, customerName: wn.customerName, propertyAddress: wn.propertyAddress, sections: noticeSections(wn), signatures: [...sig('Engineer', wn.engineerSignature, wn.engineerName), ...sig('Customer (optional)', wn.customerSignature)] };
  }
  return { type: d.type, number: d.number, createdAt: d.createdAt, status: d.status, customerName: d.customerName, propertyAddress: d.propertyAddress, sections: c.sections, showBank: c.showBank };
}

/**
 * Invoices get their own layout (I3). Landlord and homeowner gas safety records print on the one-page landscape grid (R5) when gas certificates are on;
 * everything else (and service records) uses the shared template as before.
 */
async function renderPdf(db: Db, eng: Pick<Engineer, 'id' | 'settings' | 'branding'>, details: BusinessDetails, d: Document, publicLink = false): Promise<Uint8Array> {
  const biz = details.logo ? details : { ...details, logo: demoLogo(eng) };
  const inv = d.type === 'invoice' ? (d.content as unknown as InvoiceContent) : null;
  if (inv?.lines) {
    return renderInvoicePdf(biz, {
      number: d.number, issueDate: d.createdAt, dueDate: inv.dueDate, status: d.status, paidAt: inv.paidAt,
      // Invoices made before I3 only saved one address: the customer's, or the property's.
      billToName: inv.billToName ?? d.customerName, billToAddress: inv.billToName !== undefined ? (inv.billToAddress ?? null) : d.propertyAddress,
      jobAddress: inv.jobAddress ?? null, lines: inv.lines, vat: inv.vat,
    });
  }
  const gsr = isRecordType(d.type) ? gsrFromContent(d.content) : null;
  if (!gsr || kindOf(gsr) === 'service' || !isFeatureOn(eng, 'certificates')) return renderDocumentPdf(biz, toPdfDocument(d));
  // The private link has no signed-in engineer, so it reads directly (like the rest of getPublicDocument); Gary's own view stays inside his tenancy.
  const mine = and(eq(documents.engineerId, eng.id), eq(documents.type, 'warning_notice'));
  const rows = publicLink ? await db.select().from(documents).where(mine) : await withTenant(db, eng.id, (tx) => tx.select().from(documents).where(mine));
  const notices: LinkedNotice[] = rows.flatMap((n) => {
    const wn = n.status === 'void' ? null : noticeFromContent(n.content);
    return wn && wn.recordId === d.id ? [{ number: n.number, location: wn.location, appliance: wn.appliance }] : [];
  });
  return renderGsrPdf(biz, { record: gsr, number: d.number, status: d.status, customerPhone: d.customerPhone, notices });
}

/**
 * The PDF Gary sees. If he hasn't saved his business details yet it still opens, using what we already know
 * (business name, Gas Safe number, mobile) – the document page tells him to add the rest.
 */
export async function documentPdf(db: Db, engId: string, d: Document): Promise<Uint8Array | null> {
  const eng = await findEngineerById(db, engId);
  if (!eng) return null;
  const biz = (await getBusinessDetails(db, engId))
    ?? { ...DEFAULT_BUSINESS, tradingName: eng.businessName, gasSafeNumber: eng.gasSafeNumber ?? '', engineerName: eng.branding.ownerFirstName ?? '', phone: eng.mobileNumber ?? '' };
  return renderPdf(db, eng, biz, d);
}

/** Demo only: the fictional business's logo (PNG next to its SVG in public/) until the engineer uploads their own. */
function demoLogo(eng: Pick<Engineer, 'branding'>): string {
  const url = eng.branding.logoUrl;
  if (!isDemo() || !url?.startsWith('/demo/')) return '';
  try { return readFileSync(path.join(process.cwd(), 'public', url.replace(/\.svg$/, '.png'))).toString('base64'); } catch { return ''; }
}

/** Why a document can't go out yet (not finished, no business details), or null. Shared by sending and sharing. */
async function finishedProblem(db: Db, eng: Engineer, d: Document): Promise<string | null> {
  const gsr = isRecordType(d.type) ? gsrFromContent(d.content) : null;
  if (isRecordType(d.type) && (!gsr || recordProblems(gsr).length)) return 'This record isn’t finished yet';
  const wn = d.type === 'warning_notice' ? noticeFromContent(d.content) : null;
  if (d.type === 'warning_notice' && (!wn || noticeProblems(wn).length)) return 'This notice isn’t finished yet';
  if (!(await getBusinessDetails(db, eng.id))) return 'Fill in your business details first';
  return null;
}

export interface SendResult { ok: boolean; error?: string }

/**
 * Send the customer a private link to the document, by text or email. The link is created on first send and
 * stays the same on re-sends. Only the link is sent – never the document contents or bank details.
 */
export async function sendDocument(db: Db, p: Providers, eng: Engineer, id: string, via: 'sms' | 'email', clock: Clock): Promise<SendResult> {
  mustBeOn(eng);
  const d = await getDocument(db, eng.id, id);
  if (!d) throw new DocumentError('Document not found');
  if (d.status === 'void') return { ok: false, error: 'This document has been cancelled' };
  const bad = await finishedProblem(db, eng, d);
  if (bad) return { ok: false, error: bad };
  if (via === 'sms' && !d.customerPhone) return { ok: false, error: 'No mobile number for this customer' };
  if (via === 'email' && !d.customerEmail) return { ok: false, error: 'No email address for this customer' };
  if (via === 'sms' && (await isOptedOut(db, eng.id, d.customerPhone!))) return { ok: false, error: 'This customer has asked not to get texts' };

  await setDueOnSend(db, eng, d, clock);
  const token = d.shareToken ?? randomBytes(24).toString('base64url');
  const label = DOCUMENT_TYPES[d.type as DocumentType]?.label.toLowerCase() ?? 'document';
  const url = shareUrl(token);
  try {
    if (via === 'sms') {
      const body = `${eng.businessName}: your ${label} ${d.number} is ready: ${url}`;
      const { sid } = await p.messenger.send({ from: eng.businessNumber, to: d.customerPhone!, body });
      await recordOutbound(db, eng, null, 'document', d.customerPhone!, body, sid);
    } else {
      await p.email.send({ to: d.customerEmail!, subject: `${eng.businessName}: your ${label} ${d.number}`, body: `Hello ${d.customerName},\n\nYour ${label} ${d.number} is ready. You can see it and save it here:\n${url}\n\n${eng.businessName}` });
    }
  } catch (e) {
    console.error('Sending a document failed:', (e as Error).message);
    return { ok: false, error: e instanceof TextHeldBack ? e.message : 'It didn’t send. Please try again.' };
  }
  await withTenant(db, eng.id, (tx) => tx.update(documents).set({ shareToken: token, status: d.status === 'paid' ? 'paid' : 'sent', sentAt: clock.now() }).where(eq(documents.id, d.id)));
  return { ok: true };
}

/** Stop the private link working. The document stays; sending it again makes a new link. */
export async function revokeLink(db: Db, eng: Engineer, id: string): Promise<void> {
  mustBeOn(eng);
  await withTenant(db, eng.id, (tx) => tx.update(documents).set({ shareToken: null }).where(eq(documents.id, id)));
}

/** Documents are never deleted, only voided (cancelled). The link stops working. */
export async function voidDocument(db: Db, eng: Engineer, id: string, clock: Clock): Promise<void> {
  mustBeOn(eng);
  await withTenant(db, eng.id, (tx) => tx.update(documents).set({ status: 'void', voidedAt: clock.now(), shareToken: null }).where(eq(documents.id, id)));
}

export interface PublicDocument { pdf: Uint8Array; number: string; label: string; businessName: string }

/**
 * The customer's private link. Deliberately bypasses RLS: the long random token is the credential.
 * A revoked or voided document gives nothing, and the page looks the same as a wrong link.
 */
export async function getPublicDocument(db: Db, token: string): Promise<PublicDocument | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [d] = await db.select().from(documents).where(eq(documents.shareToken, token));
  if (!d || d.status === 'void') return null;
  return publicDocument(db, d);
}

/** Renders a stored document for someone without an account (customer link, L4 viewer link). The caller has already checked they may see it. */
export async function publicDocument(db: Db, d: Document): Promise<PublicDocument | null> {
  const [biz] = await db.select().from(businessDetails).where(eq(businessDetails.engineerId, d.engineerId));
  const [eng] = await db.select({ id: engineers.id, businessName: engineers.businessName, settings: engineers.settings, branding: engineers.branding }).from(engineers).where(eq(engineers.id, d.engineerId));
  if (!biz || !eng) return null;
  return { pdf: await renderPdf(db, eng, { ...DEFAULT_BUSINESS, ...biz.details }, d, true), number: d.number, label: DOCUMENT_TYPES[d.type as DocumentType]?.label ?? 'Document', businessName: eng.businessName };
}

/** A harmless example so Gary (and Matt) can see the layout and try sending before real certificates exist. */
export async function createSampleDocument(db: Db, eng: Engineer, clock: Clock): Promise<Document> {
  return createDocument(db, eng, {
    type: 'sample',
    customerName: 'Sam Example',
    customerPhone: '+447700900123',
    customerEmail: 'sam@example.com',
    propertyAddress: '4 Elm Road, Lee, London SE12 8AA',
    content: { sections: [{ heading: 'About this page', rows: [['What it is', 'A sample, so you can see how your documents will look.'], ['Your details', 'Your business details are in the header above.']] }] },
  }, clock);
}

/**
 * D2: Gary shared the document from his phone (share sheet or email app). Makes the private link if there isn't one,
 * moves a draft to sent (a paid invoice stays paid) and remembers when. Sends nothing itself.
 */
export async function markShared(db: Db, eng: Engineer, id: string, clock: Clock): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  mustBeOn(eng);
  if (!isFeatureOn(eng, 'shareDocs')) return { ok: false, error: 'Sharing is switched off' };
  const d = await getDocument(db, eng.id, id);
  if (!d) throw new DocumentError('Document not found');
  if (d.status === 'void') return { ok: false, error: 'This document has been cancelled' };
  const bad = await finishedProblem(db, eng, d);
  if (bad) return { ok: false, error: bad };
  await setDueOnSend(db, eng, d, clock);
  const token = d.shareToken ?? randomBytes(24).toString('base64url');
  const now = clock.now();
  await withTenant(db, eng.id, (tx) => tx.update(documents).set({ shareToken: token, status: d.status === 'paid' ? 'paid' : 'sent', sentAt: d.sentAt ?? now, sharedAt: now }).where(eq(documents.id, d.id)));
  return { ok: true, url: shareUrl(token) };
}
