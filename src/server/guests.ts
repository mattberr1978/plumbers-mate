import { randomBytes } from 'node:crypto';
import { and, asc, eq, isNull, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { engineers, enquiries, jobGuests, jobTasks, jobUpdates, type Engineer, type Enquiry, type JobGuest } from '@/db/schema';
import { config } from '@/config';
import { MAX_GUESTS, guestLabel, guestLinkLive, streetAndPostcode } from '@/domain/guests';
import { phoneKind, storedPhone } from '@/domain/phone';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { getEnquiry, inboxLink, isOptedOut, recordOutbound, sendEngineerSms } from './enquiries';
import { isFeatureOn } from './features';
import { MAX_PHOTOS, storePhotos, validatePhotos, type Photo } from './install';
import { render } from './templates';

/** Something Gary or the guest can put right (shown to them in plain words). */
export class GuestError extends Error {}

export const MAX_UPDATE_CHARS = 2000;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

export function guestLink(token: string): string {
  return `${config().APP_URL}/g/${token}`;
}

function mustBeOn(eng: Engineer) {
  if (!isFeatureOn(eng, 'jobGuests')) throw new GuestError('Other trades on a job is switched off');
}

async function mustGetJob(db: Db, eng: Engineer, enquiryId: string): Promise<Enquiry> {
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) throw new GuestError('Job not found');
  return e;
}

/** When the job was finished (links stop working 30 days later). Enquiries record this as their last change. */
const jobDoneAt = (e: Enquiry): Date | null => (e.status === 'done' ? e.updatedAt : null);

export interface GuestInput { name: string; trade: string; phone: string; note: string; photoKeys: string[]; showAll?: boolean }
const YOURSELF = 'tap Copy link and send the link yourself.';
/** Why no text went to a guest (Gary copies the link and sends it himself). */
export const NOT_TEXTED = {
  no_mobile: `No mobile number – ${YOURSELF}`,
  not_mobile: `That’s not a mobile, so no text went – ${YOURSELF}`,
  opted_out: `They’ve asked not to get texts from your number – ${YOURSELF}`,
  send_failed: `The text didn’t go – ${YOURSELF}`,
} as const;
export type NotTexted = keyof typeof NOT_TEXTED;

export interface InviteResult { guest: JobGuest; texted: boolean; link: string; why?: NotTexted; reason?: string }

/**
 * Add another trade to a job and text them the link from the business number. Inviting a mobile that's already
 * a guest on this job updates that guest and re-sends the link. Without a mobile, or if they've opted out,
 * the guest is still saved and Gary copies the link to send himself.
 */
export async function inviteGuest(db: Db, p: Providers, eng: Engineer, enquiryId: string, input: GuestInput, clock: Clock): Promise<InviteResult> {
  mustBeOn(eng);
  const e = await mustGetJob(db, eng, enquiryId);
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new GuestError('Please put their name');
  const trade = input.trade.trim().slice(0, 40) || 'Other';
  const note = input.note.trim().slice(0, 1000);
  const rawPhone = input.phone.trim();
  const phone = rawPhone ? storedPhone(rawPhone) : null;
  if (rawPhone && !phone) throw new GuestError('That phone number doesn’t look right');
  const photoKeys = [...new Set(input.photoKeys)];
  if (photoKeys.some((k) => !e.photoKeys.includes(k))) throw new GuestError('You can only share this job’s own photos');
  const fields = { name, trade, note, photoKeys, showAll: input.showAll ?? false };

  const guest = await withTenant(db, eng.id, async (tx) => {
    const live = await tx.select().from(jobGuests).where(and(eq(jobGuests.enquiryId, e.id), isNull(jobGuests.revokedAt)));
    const same = phone ? live.find((g) => g.phone === phone) : undefined;
    if (same) return (await tx.update(jobGuests).set(fields).where(eq(jobGuests.id, same.id)).returning())[0];
    if (live.length >= MAX_GUESTS) throw new GuestError(`A job can have up to ${MAX_GUESTS} other trades – remove one first`);
    const token = randomBytes(24).toString('base64url');
    return (await tx.insert(jobGuests).values({ engineerId: eng.id, enquiryId: e.id, phone, token, createdAt: clock.now(), ...fields }).returning())[0];
  });

  const link = guestLink(guest.token);
  const notTexted = (why: NotTexted): InviteResult => ({ guest, texted: false, link, why, reason: NOT_TEXTED[why] });
  if (!phone) return notTexted('no_mobile');
  if (phoneKind(phone) !== 'mobile') return notTexted('not_mobile');
  if (await isOptedOut(db, eng.id, phone)) return notTexted('opted_out');
  const body = render(eng, 'guestInvite', { where: streetAndPostcode(e.address, e.postcode) || 'your area', link });
  try {
    const { sid } = await p.messenger.send({ from: eng.businessNumber, to: phone, body });
    await recordOutbound(db, eng, e.id, 'guest_invite', phone, body, sid);
  } catch (err) {
    console.error('Guest invite text failed:', (err as Error).message);
    return notTexted('send_failed');
  }
  return { guest, texted: true, link };
}

/** Gary's list of the trades on a job (removed ones left out). */
export async function listGuests(db: Db, engId: string, enquiryId: string): Promise<JobGuest[]> {
  if (!/^[0-9a-f-]{36}$/i.test(enquiryId)) return [];
  return withTenant(db, engId, (tx) =>
    tx.select().from(jobGuests).where(and(eq(jobGuests.enquiryId, enquiryId), isNull(jobGuests.revokedAt))).orderBy(asc(jobGuests.createdAt)),
  );
}

/** Take a guest off the job: their link stops working straight away. */
export async function removeGuest(db: Db, eng: Engineer, guestId: string, clock: Clock): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(guestId)) return;
  await withTenant(db, eng.id, async (tx) => {
    const [g] = await tx.update(jobGuests).set({ revokedAt: clock.now() }).where(and(eq(jobGuests.id, guestId), isNull(jobGuests.revokedAt))).returning();
    // L4: their unfinished tasks go back to Unassigned, and the job card says who they were.
    if (g) await tx.update(jobTasks).set({ guestId: null, unassignedFrom: g.name }).where(and(eq(jobTasks.guestId, g.id), isNull(jobTasks.doneAt)));
  });
}

export interface UpdateView { id: string; guestId: string | null; who: string; text: string; photoKeys: string[]; at: Date }

/** Every update on a job, oldest first, for Gary (his own show as "You"). */
export async function listUpdates(db: Db, engId: string, enquiryId: string): Promise<UpdateView[]> {
  if (!/^[0-9a-f-]{36}$/i.test(enquiryId)) return [];
  const rows = await withTenant(db, engId, (tx) =>
    tx.select({ u: jobUpdates, g: { name: jobGuests.name, trade: jobGuests.trade } }).from(jobUpdates)
      .leftJoin(jobGuests, eq(jobGuests.id, jobUpdates.guestId))
      .where(eq(jobUpdates.enquiryId, enquiryId)).orderBy(asc(jobUpdates.createdAt)),
  );
  return rows.map(({ u, g }) => ({ id: u.id, guestId: u.guestId, who: g ? guestLabel(g) : 'You', text: u.text, photoKeys: u.photoKeys, at: u.createdAt }));
}

function cleanText(text: string): string {
  const t = text.trim();
  if (t.length > MAX_UPDATE_CHARS) throw new GuestError(`Please keep it under ${MAX_UPDATE_CHARS} characters`);
  return t;
}

/** Gary posts an update (text and photos) that every guest on the job sees. */
export async function postEngineerUpdate(db: Db, p: Providers, eng: Engineer, enquiryId: string, input: { text: string; photos: Photo[] }, clock: Clock): Promise<void> {
  mustBeOn(eng);
  const e = await mustGetJob(db, eng, enquiryId);
  const text = cleanText(input.text);
  const real = validatePhotos(input.photos, 0);
  if (!text && !real.length) throw new GuestError('Write something or add a photo');
  const keys = await storePhotos(db, p, e, real);
  await withTenant(db, eng.id, (tx) => tx.insert(jobUpdates).values({ engineerId: eng.id, enquiryId: e.id, guestId: null, text, photoKeys: keys, createdAt: clock.now() }));
}

// ---------- The guest's side (no account: the link is the credential) ----------

interface LiveGuest { guest: JobGuest; eng: Engineer; job: Enquiry }

/**
 * Finds a guest by their link. Deliberately bypasses RLS (like getPublicDocument): the long random token is the
 * credential. A wrong, removed or expired link, or the feature switched off, all give null – the guest sees the same page.
 */
async function liveGuest(db: Db, token: string, clock: Clock): Promise<LiveGuest | null> {
  if (!TOKEN_RE.test(token)) return null;
  const [guest] = await db.select().from(jobGuests).where(eq(jobGuests.token, token));
  if (!guest) return null;
  const [eng] = await db.select().from(engineers).where(eq(engineers.id, guest.engineerId));
  if (!eng || !isFeatureOn(eng, 'jobGuests')) return null;
  const [job] = await db.select().from(enquiries).where(and(eq(enquiries.id, guest.enquiryId), eq(enquiries.engineerId, guest.engineerId)));
  if (!job || !guestLinkLive(guest, jobDoneAt(job), clock.now())) return null;
  return { guest, eng, job };
}

export interface GuestPage {
  guestName: string;
  trade: string;
  businessName: string;
  ownerFirstName: string;
  engineerSlug: string;
  jobType: string | null;
  where: string;
  note: string;
  defect: string | null;
  photoKeys: string[];
  updates: { who: string; text: string; photoKeys: string[]; at: Date; mine: boolean }[];
  photosLeft: number;
  done: boolean;
  /** L4: this guest's own tasks (empty unless the tasks feature is on). */
  tasks: { id: string; title: string; done: boolean }[];
}

/** Only what the guest needs: never the customer's name or number, prices, invoices, the recording or other jobs. */
export async function getGuestPage(db: Db, token: string, clock: Clock): Promise<GuestPage | null> {
  const found = await liveGuest(db, token, clock);
  if (!found) return null;
  const { guest, eng, job } = found;
  const visible = guest.showAll
    ? eq(jobUpdates.enquiryId, job.id)
    : and(eq(jobUpdates.enquiryId, job.id), or(isNull(jobUpdates.guestId), eq(jobUpdates.guestId, guest.id)));
  const rows = await db.select({ u: jobUpdates, g: { name: jobGuests.name, trade: jobGuests.trade } }).from(jobUpdates)
    .leftJoin(jobGuests, eq(jobGuests.id, jobUpdates.guestId))
    .where(and(eq(jobUpdates.engineerId, eng.id), visible)).orderBy(asc(jobUpdates.createdAt));
  const first = eng.branding.ownerFirstName || eng.businessName;
  const tasks = isFeatureOn(eng, 'jobTasks')
    ? (await db.select().from(jobTasks).where(and(eq(jobTasks.guestId, guest.id), eq(jobTasks.engineerId, eng.id))).orderBy(asc(jobTasks.position), asc(jobTasks.createdAt))).map((t) => ({ id: t.id, title: t.title, done: t.doneAt !== null }))
    : [];
  const used = rows.filter(({ u }) => u.guestId === guest.id).reduce((n, { u }) => n + u.photoKeys.length, 0);
  return {
    guestName: guest.name,
    trade: guest.trade,
    businessName: eng.businessName,
    ownerFirstName: first,
    engineerSlug: eng.slug,
    jobType: job.jobType,
    where: streetAndPostcode(job.address, job.postcode),
    note: guest.note,
    defect: job.summary,
    photoKeys: guest.photoKeys,
    updates: rows.map(({ u, g }) => ({ who: g ? guestLabel(g) : `${first} (${eng.businessName})`, text: u.text, photoKeys: u.photoKeys, at: u.createdAt, mine: u.guestId === guest.id })),
    photosLeft: Math.max(0, MAX_PHOTOS - used),
    done: guest.doneAt !== null,
    tasks,
  };
}

/** L4: a guest ticks (or un-ticks) one of their own tasks. Anyone else's task, or a wrong link, does nothing. */
export async function guestSetTaskDone(db: Db, token: string, taskId: string, done: boolean, clock: Clock): Promise<boolean> {
  const found = await liveGuest(db, token, clock);
  if (!found || !isFeatureOn(found.eng, 'jobTasks') || !/^[0-9a-f-]{36}$/i.test(taskId)) return false;
  const { guest, eng } = found;
  const rows = await withTenant(db, eng.id, (tx) =>
    tx.update(jobTasks).set({ doneAt: done ? clock.now() : null }).where(and(eq(jobTasks.id, taskId), eq(jobTasks.guestId, guest.id))).returning({ id: jobTasks.id }),
  );
  return rows.length > 0;
}

/**
 * A guest posts an update and/or marks their part done. Up to 6 photos per guest, real photo types only.
 * The first "done" texts Gary; tapping it again sends nothing more.
 */
export async function postGuestUpdate(db: Db, p: Providers, token: string, input: { text: string; photos: Photo[]; done: boolean }, clock: Clock): Promise<void> {
  const found = await liveGuest(db, token, clock);
  if (!found) throw new GuestError('This link has expired');
  const { guest, eng, job } = found;
  const text = cleanText(input.text);
  const already = await db.select({ keys: jobUpdates.photoKeys }).from(jobUpdates).where(eq(jobUpdates.guestId, guest.id));
  const real = validatePhotos(input.photos, already.reduce((n, r) => n + r.keys.length, 0));
  if (!text && !real.length && !input.done) throw new GuestError('Write something or add a photo');
  const now = clock.now();
  if (text || real.length) {
    const keys = await storePhotos(db, p, job, real);
    await withTenant(db, eng.id, (tx) => tx.insert(jobUpdates).values({ engineerId: eng.id, enquiryId: job.id, guestId: guest.id, text, photoKeys: keys, createdAt: now }));
  }
  if (input.done) {
    // Claim it first, so a double tap can't text Gary twice.
    const claimed = await withTenant(db, eng.id, (tx) =>
      tx.update(jobGuests).set({ doneAt: now }).where(and(eq(jobGuests.id, guest.id), isNull(jobGuests.doneAt))).returning({ id: jobGuests.id }),
    );
    if (claimed.length) {
      const body = `${guestLabel(guest)} says their part is done at ${streetAndPostcode(job.address, job.postcode) || 'the job'}: ${inboxLink(job.id)}`;
      await sendEngineerSms(db, p, eng, 'customer_reply', body, job.id);
    }
  }
}

/** The guest's own file route: only photos that are on their page. */
export async function guestCanSeeFile(db: Db, token: string, key: string, clock: Clock): Promise<boolean> {
  const page = await getGuestPage(db, token, clock);
  if (!page) return false;
  return page.photoKeys.includes(key) || page.updates.some((u) => u.photoKeys.includes(key));
}
