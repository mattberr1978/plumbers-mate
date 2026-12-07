import { randomBytes } from 'node:crypto';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, customers, documents, engineers, enquiries, jobGuests, jobTasks, jobUpdates, jobViewers, type Document, type Engineer, type Enquiry, type JobViewer } from '@/db/schema';
import { config } from '@/config';
import { streetAndPostcode } from '@/domain/guests';
import { DOCUMENT_TYPES_FOR, MAX_VIEWERS, ROLE_LABELS, ROLE_SEES, isRole, timelineFor, viewerLinkLive, type Role, type TimelineStep } from '@/domain/job-hub';
import { DOCUMENT_TYPES, type DocumentType } from '@/domain/documents';
import { formatMoney, type InvoiceContent } from '@/domain/invoices';
import { phoneKind, storedPhone } from '@/domain/phone';
import { londonDate, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { publicDocument, type PublicDocument } from './documents';
import { getEnquiry, isOptedOut, recordOutbound } from './enquiries';
import { isFeatureOn } from './features';
import { GuestError } from './guests';
import { render } from './templates';

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const UUID = /^[0-9a-f-]{36}$/i;

export const viewerLink = (token: string) => `${config().APP_URL}/s/${token}`;

function mustBeOn(eng: Engineer) {
  if (!isFeatureOn(eng, 'jobViewers')) throw new GuestError('Progress links are switched off');
}

export interface ViewerInput { role: string; name: string; phone?: string; email?: string }
export interface ViewerInviteResult { viewer: JobViewer; texted: boolean; link: string; reason?: string }

/** Gary shares a read-only progress link. Texted from the business number when there's a mobile; otherwise he copies the link. */
export async function inviteViewer(db: Db, p: Providers, eng: Engineer, enquiryId: string, input: ViewerInput, clock: Clock): Promise<ViewerInviteResult> {
  mustBeOn(eng);
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) throw new GuestError('Job not found');
  if (!isRole(input.role)) throw new GuestError('Pick who this is');
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new GuestError('Please put their name');
  const rawPhone = (input.phone ?? '').trim();
  const phone = rawPhone ? storedPhone(rawPhone) : null;
  if (rawPhone && !phone) throw new GuestError('That phone number doesn’t look right');
  const email = (input.email ?? '').trim().toLowerCase().slice(0, 120) || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new GuestError('That email doesn’t look right');

  const viewer = await withTenant(db, eng.id, async (tx) => {
    const live = await tx.select().from(jobViewers).where(and(eq(jobViewers.enquiryId, e.id), isNull(jobViewers.revokedAt)));
    if (live.length >= MAX_VIEWERS) throw new GuestError(`A job can have up to ${MAX_VIEWERS} progress links – remove one first`);
    const token = randomBytes(24).toString('base64url');
    return (await tx.insert(jobViewers).values({ engineerId: eng.id, enquiryId: e.id, role: input.role, name, phone, email, token, createdAt: clock.now() }).returning())[0];
  });

  const link = viewerLink(viewer.token);
  const no = (reason: string): ViewerInviteResult => ({ viewer, texted: false, link, reason });
  if (!phone) return no('No mobile number – tap Copy link and send the link yourself.');
  if (phoneKind(phone) !== 'mobile') return no('That’s not a mobile, so no text went – tap Copy link and send the link yourself.');
  if (await isOptedOut(db, eng.id, phone)) return no('They’ve asked not to get texts from your number – tap Copy link and send the link yourself.');
  const body = render(eng, 'viewerInvite', { where: streetAndPostcode(e.address, e.postcode) || 'your property', link });
  try {
    const { sid } = await p.messenger.send({ from: eng.businessNumber, to: phone, body });
    await recordOutbound(db, eng, e.id, 'viewer_invite', phone, body, sid);
  } catch (err) {
    console.error('Viewer invite text failed:', (err as Error).message);
    return no('The text didn’t go – tap Copy link and send the link yourself.');
  }
  return { viewer, texted: true, link };
}

export async function listViewers(db: Db, engId: string, enquiryId: string): Promise<JobViewer[]> {
  if (!UUID.test(enquiryId)) return [];
  return withTenant(db, engId, (tx) => tx.select().from(jobViewers).where(and(eq(jobViewers.enquiryId, enquiryId), isNull(jobViewers.revokedAt))).orderBy(asc(jobViewers.createdAt)));
}

export async function removeViewer(db: Db, eng: Engineer, viewerId: string, clock: Clock): Promise<void> {
  if (!UUID.test(viewerId)) return;
  await withTenant(db, eng.id, (tx) => tx.update(jobViewers).set({ revokedAt: clock.now() }).where(and(eq(jobViewers.id, viewerId), isNull(jobViewers.revokedAt))));
}

// ---------- The viewer's side (no account: the link is the credential) ----------

export interface ViewerPage {
  role: Role;
  roleLabel: string;
  viewerName: string;
  businessName: string;
  engineerSlug: string;
  where: string;
  timeline: TimelineStep[];
  documents: { id: string; label: string; number: string }[];
  photoKeys: string[];
  prices: { number: string; total: string; status: string }[];
  tenant: string | null;
}

interface Found { viewer: JobViewer; role: Role; eng: Engineer; job: Enquiry; page: ViewerPage; docs: Document[] }

const samePhone = (a: string | null | undefined, b: string | null | undefined) => {
  const x = a ? storedPhone(a) : null;
  const y = b ? storedPhone(b) : null;
  return !!x && x === y;
};

/**
 * Finds a viewer by their link and works out what their role may see. Deliberately bypasses RLS (like getPublicDocument):
 * the long random token is the credential. A wrong or removed link, an expired one (12 months after complete) or the
 * feature switched off all give null – the viewer sees the same page.
 */
async function build(db: Db, token: string, clock: Clock): Promise<Found | null> {
  if (!TOKEN_RE.test(token)) return null;
  const [viewer] = await db.select().from(jobViewers).where(eq(jobViewers.token, token));
  if (!viewer || !isRole(viewer.role)) return null;
  const [eng] = await db.select().from(engineers).where(eq(engineers.id, viewer.engineerId));
  if (!eng || !isFeatureOn(eng, 'jobViewers')) return null;
  const [job] = await db.select().from(enquiries).where(and(eq(enquiries.id, viewer.enquiryId), eq(enquiries.engineerId, eng.id)));
  if (!job) return null;
  const complete = job.status === 'done' ? job.updatedAt : null;
  if (!viewerLinkLive(viewer, complete, clock.now())) return null;
  const role = viewer.role;
  const sees = ROLE_SEES[role];

  const [customer] = await db.select().from(customers).where(and(eq(customers.engineerId, eng.id), job.customerId ? eq(customers.id, job.customerId) : eq(customers.enquiryId, job.id)));
  const mine = await db.select().from(documents).where(and(eq(documents.engineerId, eng.id)));
  const linked = (d: Document) => {
    const cid = (d.content as { customerId?: unknown }).customerId;
    return (customer && cid === customer.id) || (!!job.customerPhone && samePhone(d.customerPhone, job.customerPhone));
  };
  const forJob = mine.filter((d) => d.status !== 'void' && d.status !== 'draft' && linked(d));
  const allowedTypes = DOCUMENT_TYPES_FOR[sees.documents];
  const docs = forJob.filter((d) => allowedTypes.includes(d.type)).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const certs = forJob.filter((d) => DOCUMENT_TYPES_FOR.certificates.includes(d.type));

  const billPayer = (customer && (samePhone(viewer.phone, customer.phone) || (!!viewer.email && viewer.email === customer.email?.toLowerCase())))
    || samePhone(viewer.phone, job.customerPhone);
  const prices = sees.prices === 'if_bill_payer' && billPayer
    ? forJob.filter((d) => d.type === 'invoice').map((d) => {
        const c = d.content as unknown as InvoiceContent;
        return { number: d.number, total: formatMoney(c.totalPence ?? 0), status: d.status === 'paid' ? 'Paid' : 'To pay' };
      })
    : [];

  const guests = await db.select().from(jobGuests).where(eq(jobGuests.enquiryId, job.id));
  const tasks = await db.select().from(jobTasks).where(eq(jobTasks.enquiryId, job.id)).orderBy(asc(jobTasks.doneAt));
  const tasksDone = tasks.flatMap((t) => {
    const g = guests.find((x) => x.id === t.guestId);
    return g && t.doneAt ? [{ trade: g.trade, at: t.doneAt }] : [];
  });
  const [booking] = await db.select().from(bookings).where(and(eq(bookings.enquiryId, job.id), eq(bookings.status, 'booked'))).limit(1);
  const updates = guests.length ? await db.select({ at: jobUpdates.createdAt }).from(jobUpdates).where(and(eq(jobUpdates.enquiryId, job.id), inArray(jobUpdates.guestId, guests.map((g) => g.id)))) : [];
  const started = [...tasksDone.map((t) => t.at), ...updates.map((u) => u.at)].sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  const certAt = certs.length ? new Date(Math.max(...certs.map((d) => d.createdAt.getTime()))) : null;
  const timeline = timelineFor({ receivedAt: job.createdAt, bookedDate: booking?.bookedDate ?? null, today: londonDate(clock.now()), startedAt: started, tasksDone, certificatesAt: certAt, completeAt: complete });

  const photoKeys = sees.photos ? [...new Set(guests.filter((g) => !g.revokedAt).flatMap((g) => g.photoKeys))].filter((k) => job.photoKeys.includes(k)) : [];
  const tenant = sees.tenant && (job.customerName || job.customerPhone) ? [job.customerName, job.customerPhone].filter(Boolean).join(' · ') : null;

  const page: ViewerPage = {
    role,
    roleLabel: ROLE_LABELS[role],
    viewerName: viewer.name,
    businessName: eng.businessName,
    engineerSlug: eng.slug,
    where: streetAndPostcode(job.address, job.postcode),
    timeline,
    documents: docs.map((d) => ({ id: d.id, label: DOCUMENT_TYPES[d.type as DocumentType]?.label ?? 'Document', number: d.number })),
    photoKeys,
    prices,
    tenant,
  };
  return { viewer, role, eng, job, page, docs };
}

export async function getViewerPage(db: Db, token: string, clock: Clock): Promise<ViewerPage | null> {
  return (await build(db, token, clock))?.page ?? null;
}

/** The PDF of one document – only if it is on this viewer's own page. */
export async function getViewerDocument(db: Db, token: string, docId: string, clock: Clock): Promise<PublicDocument | null> {
  const found = await build(db, token, clock);
  const d = found?.docs.find((x) => x.id === docId);
  return d ? publicDocument(db, d) : null;
}

/** A photo on this viewer's page (and no other file). */
export async function viewerCanSeeFile(db: Db, token: string, key: string, clock: Clock): Promise<boolean> {
  return !!(await getViewerPage(db, token, clock))?.photoKeys.includes(key);
}
