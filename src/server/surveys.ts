import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { customers, enquiries, surveys, type Engineer, type Enquiry, type Property, type Survey } from '@/db/schema';
import type { Clock } from '@/domain/time';
import { MAX_SURVEY_PDF_BYTES, MAX_SURVEY_TEXT, isPriority, parseDate, partsList, type JobMaterial, type ReadSurvey } from '@/domain/survey';
import { pdfText } from '@/lib/pdf-text';
import type { Providers } from '@/providers';
import { addProperty, createCustomer, listProperties, tidyPostcode } from './customers';
import { isFeatureOn } from './features';
import { InstallError, validatePhotos, type Photo } from './install';
import { createManualJob } from './new-job';

/**
 * L3 "Surveys and materials lists in". Gary adds a works order (PDF, photos or pasted text); it is read, he checks it on
 * the review screen, and **Create job** makes a job (J2) with the order number, works and a materials checklist.
 * Nothing becomes a job without his tap, and nothing is texted to anyone.
 */

export class SurveyError extends Error {}
/** The order number is already on one of Gary's jobs. */
export class DuplicateOrderError extends SurveyError {
  constructor(readonly orderRef: string, readonly enquiryId: string, readonly where: string) {
    super(`Already a job: ${orderRef} at ${where}`);
  }
}

/** Surveys live in Paperwork and make a saved customer, so they need the business details switch on too. */
export const surveysOn = (eng: Pick<Engineer, 'settings'>) => isFeatureOn(eng, 'surveysIn') && isFeatureOn(eng, 'paperwork');

function mustBeOn(eng: Engineer) {
  if (!surveysOn(eng)) throw new SurveyError('Surveys are switched off');
}

const UUID = /^[0-9a-f-]{36}$/i;
const PHOTO_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif' };
const isPdf = (b: Uint8Array) => new TextDecoder().decode(b.slice(0, 1024)).includes('%PDF-');

export interface NewSurvey { text?: string | null; pdf?: { name: string; data: Uint8Array } | null; photos?: Photo[] }

/** Save what Gary added and read it. A scanned PDF or photos the reader can't manage are kept, with nothing read. */
export async function addSurvey(db: Db, p: Providers, eng: Engineer, input: NewSurvey, clock: Clock): Promise<Survey> {
  mustBeOn(eng);
  const pasted = input.text?.trim() ?? '';
  const pdf = input.pdf && input.pdf.data.byteLength > 0 ? input.pdf : null;
  let photos: Photo[] = [];
  try { photos = validatePhotos(input.photos ?? [], 0); } catch (e) { if (e instanceof InstallError) throw new SurveyError(e.message); throw e; }
  if (!pasted && !pdf && !photos.length) throw new SurveyError('Add a PDF, photos or paste the text');
  if (pasted.length > MAX_SURVEY_TEXT) throw new SurveyError('That text is too long – paste just the works order');
  if (pdf) {
    if (pdf.data.byteLength > MAX_SURVEY_PDF_BYTES) throw new SurveyError(`“${pdf.name}” is over 10MB.`);
    if (!isPdf(pdf.data)) throw new SurveyError(`“${pdf.name}” isn't a PDF.`);
  }

  const id = crypto.randomUUID();
  const fileKeys: string[] = [];
  if (pdf) {
    const key = `${eng.id}/surveys/${id}/${crypto.randomUUID()}.pdf`;
    await p.files.put(key, pdf.data, 'application/pdf');
    fileKeys.push(key);
  }
  for (const ph of photos) {
    const key = `${eng.id}/surveys/${id}/${crypto.randomUUID()}.${PHOTO_EXT[ph.type] ?? 'img'}`;
    await p.files.put(key, ph.data, ph.type);
    fileKeys.push(key);
  }

  const text = [pasted, pdf ? await pdfText(pdf.data) : ''].filter(Boolean).join('\n\n').slice(0, MAX_SURVEY_TEXT);
  let read: ReadSurvey[] = [];
  try {
    // A scanned PDF has no text: its pages aren't sent as photos (Gary can add photos of it instead).
    read = text || photos.length ? await p.surveyReader.read({ text: text || undefined, images: photos.map((ph) => ph.data) }) : [];
  } catch (e) {
    console.error('Survey reading failed:', (e as Error).message);
  }

  const [row] = await withTenant(db, eng.id, (tx) =>
    tx.insert(surveys).values({ id, engineerId: eng.id, fileKeys, text: text || null, read, jobIds: read.map(() => null), createdAt: clock.now() }).returning(),
  );
  return row;
}

export async function getSurvey(db: Db, engId: string, id: string): Promise<Survey | null> {
  if (!UUID.test(id)) return null;
  const [row] = await withTenant(db, engId, (tx) => tx.select().from(surveys).where(eq(surveys.id, id)));
  return row ?? null;
}

export async function listSurveys(db: Db, engId: string): Promise<Survey[]> {
  return withTenant(db, engId, (tx) => tx.select().from(surveys).where(sql`${surveys.status} <> 'dismissed'`).orderBy(desc(surveys.createdAt)).limit(50));
}

export async function countNewSurveys(db: Db, engId: string): Promise<number> {
  const [r] = await withTenant(db, engId, (tx) => tx.select({ n: sql<number>`count(*)::int` }).from(surveys).where(eq(surveys.status, 'new')));
  return r?.n ?? 0;
}

export async function dismissSurvey(db: Db, eng: Engineer, id: string): Promise<void> {
  mustBeOn(eng);
  if (!UUID.test(id)) return;
  await withTenant(db, eng.id, (tx) => tx.update(surveys).set({ status: 'dismissed' }).where(eq(surveys.id, id)));
}

/** The job already carrying this order number (any case), if there is one. */
export async function duplicateOrder(db: Db, engId: string, orderRef: string): Promise<{ enquiryId: string; where: string } | null> {
  const ref = orderRef.trim();
  if (!ref) return null;
  const [row] = await withTenant(db, engId, (tx) =>
    tx.select({ id: enquiries.id, address: enquiries.address, postcode: enquiries.postcode }).from(enquiries)
      .where(and(isNotNull(enquiries.orderRef), sql`lower(${enquiries.orderRef}) = ${ref.toLowerCase()}`))
      .orderBy(desc(enquiries.createdAt)).limit(1),
  );
  return row ? { enquiryId: row.id, where: row.address ?? row.postcode ?? 'an address' } : null;
}

const clean = (s?: string | null) => s?.trim() || null;
const sameText = (a?: string | null, b?: string | null) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** The client as a saved Letting agent (reused when the same company name comes again). */
async function clientCustomer(db: Db, eng: Engineer, client: string) {
  const all = await withTenant(db, eng.id, (tx) => tx.select().from(customers).where(eq(customers.kind, 'agent')));
  return all.find((c) => sameText(c.companyName, client)) ?? createCustomer(db, eng, { kind: 'agent', companyName: client });
}

/**
 * Make job number `index` of a survey from what Gary checked (`edited`). Saved as "Not booked yet" in the inbox for him
 * to book. Refuses an order number already on one of his jobs unless he insists (`allowDuplicate`).
 */
export async function createJobFromSurvey(db: Db, p: Providers, eng: Engineer, surveyId: string, index: number, edited: ReadSurvey, opts: { allowDuplicate?: boolean }, clock: Clock): Promise<{ enquiryId: string }> {
  mustBeOn(eng);
  const survey = await getSurvey(db, eng.id, surveyId);
  if (!survey || survey.status === 'dismissed') throw new SurveyError('Survey not found');
  const count = Math.max(survey.read.length, 1);
  if (!Number.isInteger(index) || index < 0 || index >= count) throw new SurveyError('Survey not found');
  if (survey.jobIds[index]) throw new SurveyError('That job is already made');

  const client = clean(edited.client);
  const address = clean(edited.address);
  const orderRef = clean(edited.orderRef);
  if (!client) throw new SurveyError('Add who sent it');
  if (!address) throw new SurveyError('Add the job’s house number and street');
  if (orderRef && !opts.allowDuplicate) {
    const dup = await duplicateOrder(db, eng.id, orderRef);
    if (dup) throw new DuplicateOrderError(orderRef, dup.enquiryId, dup.where);
  }
  const postcode = tidyPostcode(edited.postcode);

  // Who (the agent) and where (their property, with the tenant so Gary can ring them to get in).
  const customer = await clientCustomer(db, eng, client);
  const props = await listProperties(db, eng.id, customer.id);
  const property = props.find((x) => sameText(x.address, address) && tidyPostcode(x.postcode) === postcode)
    ?? await addProperty(db, eng, customer.id, { address, postcode, tenantName: edited.tenantName, tenantPhone: edited.tenantPhone, rented: true });

  const { enquiry } = await createManualJob(db, p, eng, { customerId: customer.id, where: property.id, kind: 'other', when: null, contact: null }, clock);

  const works = edited.works.map((w) => w.trim()).filter(Boolean);
  const materials: JobMaterial[] = edited.materials.filter((m) => m.item?.trim()).map((m) => ({ ...m, got: false }));
  const first = works[0] ?? (orderRef ? `Works order ${orderRef}` : 'Works order');
  await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({
    orderRef,
    targetDate: edited.targetDate ? parseDate(edited.targetDate) : null,
    works,
    materials,
    summary: first.length > 90 ? `${first.slice(0, 89).replace(/\s+\S*$/, '')}…` : first,
    orderPriority: isPriority(edited.priority) ? edited.priority : null,
  }).where(eq(enquiries.id, enquiry.id)));

  const jobIds = Array.from({ length: count }, (_, i) => survey.jobIds[i] ?? null);
  jobIds[index] = enquiry.id;
  await withTenant(db, eng.id, (tx) => tx.update(surveys).set({ jobIds, status: jobIds.every(Boolean) ? 'job_created' : 'new' }).where(eq(surveys.id, survey.id)));
  return { enquiryId: enquiry.id };
}

/** Tick a material off (or back on) on a job. */
export async function setMaterialGot(db: Db, eng: Engineer, enquiryId: string, index: number, got: boolean): Promise<void> {
  mustBeOn(eng);
  if (!UUID.test(enquiryId)) throw new SurveyError('Job not found');
  await withTenant(db, eng.id, async (tx) => {
    const [e] = await tx.select({ materials: enquiries.materials }).from(enquiries).where(eq(enquiries.id, enquiryId));
    if (!e) throw new SurveyError('Job not found');
    if (!Number.isInteger(index) || index < 0 || index >= e.materials.length) throw new SurveyError('Material not found');
    const materials = e.materials.map((m, i) => (i === index ? { ...m, got } : m));
    await tx.update(enquiries).set({ materials }).where(eq(enquiries.id, enquiryId));
  });
}

/** The text Gary sends his merchant. Built only from the order number, address and materials – never the tenant. */
export function partsListText(eng: Pick<Engineer, 'businessName' | 'branding'>, e: Pick<Enquiry, 'orderRef' | 'address' | 'postcode' | 'materials'>): string {
  return partsList({ ref: e.orderRef, street: e.address, postcode: e.postcode, materials: e.materials, firstName: eng.branding.ownerFirstName || 'Gary', business: eng.businessName });
}

/** The saved property a works-order job is at (for the tenant's name and phone on the job). */
export async function worksOrderSite(db: Db, engId: string, customerId: string, e: Pick<Enquiry, 'address' | 'postcode'>): Promise<Property | null> {
  const props = await listProperties(db, engId, customerId);
  const line = (e.address ?? '').trim().toLowerCase();
  return props.find((x) => [x.address, x.line2].filter((v) => v?.trim()).join(', ').toLowerCase() === line && tidyPostcode(x.postcode) === tidyPostcode(e.postcode)) ?? null;
}
