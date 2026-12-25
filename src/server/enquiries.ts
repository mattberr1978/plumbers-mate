import { and, desc, eq, gte, inArray, isNotNull } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { Db, Tx } from '@/db/client';
import { withTenant } from '@/db/client';
import { engineers, enquiries, messages, optOuts, processedEvents, type Engineer, type Enquiry, type MessageKind } from '@/db/schema';
import type { EnquirySource, JobType } from '@/domain/types';
import { urgencyOf } from '@/domain/jobs';
import { phoneKind, storedPhone } from '@/domain/phone';
import { extractPostcode, isFullPostcode, outcodeOf } from '@/domain/postcode';
import { ackPhrase, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { config } from '@/config';
import { safeError } from '@/lib/safe-error';
import { render } from './templates';
import { isFeatureOn } from './features';
import { isBoilerJob } from '@/domain/boiler-photos';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function findEngineerByNumber(db: Db, businessNumber: string): Promise<Engineer | null> {
  const [row] = await db.select().from(engineers).where(eq(engineers.businessNumber, businessNumber));
  return row ?? null;
}
export async function findEngineerBySlug(db: Db, slug: string): Promise<Engineer | null> {
  const [row] = await db.select().from(engineers).where(eq(engineers.slug, slug));
  return row ?? null;
}
export async function findEngineerByDomain(db: Db, domain: string): Promise<Engineer | null> {
  const [row] = await db.select().from(engineers).where(eq(engineers.domain, domain.toLowerCase()));
  return row ?? null;
}
export async function findEngineerById(db: Db, id: string): Promise<Engineer | null> {
  const [row] = await db.select().from(engineers).where(eq(engineers.id, id));
  return row ?? null;
}

/** Records a webhook event id; returns false if it was already processed (provider retry). */
export async function markEventProcessed(db: Db, sid: string): Promise<boolean> {
  const rows = await db.insert(processedEvents).values({ sid }).onConflictDoNothing().returning();
  return rows.length > 0;
}

/**
 * Run fn at most once per provider event. If fn throws, the event is un-marked so the
 * provider's retry gets processed instead of silently dropped. Returns false if already done.
 */
export async function onceEvent(db: Db, sid: string, fn: () => Promise<void>): Promise<boolean> {
  if (!(await markEventProcessed(db, sid))) return false;
  try {
    await fn();
    return true;
  } catch (e) {
    await db.delete(processedEvents).where(eq(processedEvents.sid, sid));
    throw e;
  }
}

export interface IntakeInput {
  source: EnquirySource;
  rawPhone: string;
  jobType?: JobType | null;
  customerName?: string;
  text?: string;
  postcode?: string;
  recordingKey?: string;
}

function moreUrgent(a: JobType | null, b: JobType | null | undefined): JobType | null {
  if (!b) return a;
  if (!a) return b;
  return urgencyOf(b) < urgencyOf(a) ? b : a;
}

export async function getEnquiry(db: Db, engId: string, id: string): Promise<Enquiry | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await withTenant(db, engId, (tx) => tx.select().from(enquiries).where(eq(enquiries.id, id)));
  return row ?? null;
}

async function findRecentOpen(tx: Tx, phone: string, since: Date): Promise<Enquiry | null> {
  const [row] = await tx
    .select()
    .from(enquiries)
    .where(and(eq(enquiries.customerPhone, phone), inArray(enquiries.status, ['open', 'snoozed']), gte(enquiries.createdAt, since)))
    .orderBy(desc(enquiries.createdAt))
    .limit(1);
  return row ?? null;
}

/** New enquiry, or attach to the same caller's open enquiry from the last 24h. Withheld callers always get a new one. */
export async function createOrAttachEnquiry(db: Db, eng: Engineer, input: IntakeInput, clock: Clock): Promise<{ enquiry: Enquiry; created: boolean }> {
  const now = clock.now();
  const kind = phoneKind(input.rawPhone);
  const phone = storedPhone(input.rawPhone);
  const text = input.text?.trim() || null;
  return withTenant(db, eng.id, async (tx) => {
    const existing = phone ? await findRecentOpen(tx, phone, new Date(now.getTime() - DAY_MS)) : null;
    if (existing) {
      const jobType = moreUrgent(existing.jobType, input.jobType);
      const [row] = await tx
        .update(enquiries)
        .set({
          jobType,
          urgency: urgencyOf(jobType),
          transcript: text ? (existing.transcript ? `${existing.transcript}\n\n${text}` : text) : existing.transcript,
          customerName: existing.customerName ?? input.customerName ?? null,
          postcode: existing.postcode && isFullPostcode(existing.postcode) ? existing.postcode : input.postcode ?? existing.postcode,
          recordingKey: input.recordingKey ?? existing.recordingKey,
          status: 'open',
          updatedAt: now,
        })
        .where(eq(enquiries.id, existing.id))
        .returning();
      return { enquiry: row, created: false };
    }
    const [row] = await tx
      .insert(enquiries)
      .values({
        engineerId: eng.id,
        source: input.source,
        jobType: input.jobType ?? null,
        urgency: urgencyOf(input.jobType ?? null),
        customerName: input.customerName ?? null,
        customerPhone: phone,
        phoneKind: kind,
        postcode: input.postcode ?? null,
        transcript: text,
        recordingKey: input.recordingKey ?? null,
        installToken: randomBytes(16).toString('base64url'),
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return { enquiry: row, created: true };
  });
}

/** Fill in postcode, area and van travel time from the explicit postcode or the transcript. */
export async function enrichEnquiry(db: Db, p: Providers, eng: Engineer, enquiryId: string): Promise<Enquiry> {
  const enquiry = await getEnquiry(db, eng.id, enquiryId);
  if (!enquiry) throw new Error('Enquiry not found');
  const candidate =
    enquiry.postcode && isFullPostcode(enquiry.postcode) ? enquiry.postcode : extractPostcode(enquiry.transcript) ?? enquiry.postcode;
  if (!candidate) return enquiry;
  const info = await p.postcodes.lookup(candidate);
  if (!info) return enquiry;
  const minutes = await p.travel.minutesFrom(outcodeOf(eng.basePostcode), info.postcode);
  const [row] = await withTenant(db, eng.id, (tx) =>
    tx
      .update(enquiries)
      .set({ postcode: info.postcode, outcode: info.outcode, areaName: info.areaName, travelMinutes: minutes })
      .where(eq(enquiries.id, enquiryId))
      .returning(),
  );
  return row;
}

export async function isOptedOut(db: Db, engId: string, phone: string): Promise<boolean> {
  const rows = await withTenant(db, engId, (tx) => tx.select().from(optOuts).where(eq(optOuts.phone, phone)));
  return rows.length > 0;
}

/** Keep a sent text in the history. The text has already gone, so a problem here must never look like a failed send (it would go twice). */
export async function recordOutbound(db: Db, eng: Engineer, enquiryId: string | null, kind: MessageKind, to: string, body: string, sid: string) {
  try {
    await withTenant(db, eng.id, (tx) =>
      tx.insert(messages).values({ engineerId: eng.id, enquiryId, direction: 'out', kind, toNumber: to, fromNumber: eng.businessNumber, body, providerSid: sid }),
    );
  } catch (e) {
    console.error(`Sent text not saved in the history (${kind}):`, safeError(e));
  }
}

/** Text the customer from the business number. Only UK mobiles that haven't opted out. */
export async function sendCustomerSms(db: Db, p: Providers, eng: Engineer, enquiry: Enquiry, kind: MessageKind, body: string): Promise<boolean> {
  if (enquiry.phoneKind !== 'mobile' || !enquiry.customerPhone) return false;
  if (await isOptedOut(db, eng.id, enquiry.customerPhone)) return false;
  let sid: string;
  try {
    // F1: a WhatsApp enquiry is answered on WhatsApp.
    const channel = enquiry.source === 'whatsapp' ? { channel: 'whatsapp' as const } : {};
    ({ sid } = await p.messenger.send({ from: eng.businessNumber, to: enquiry.customerPhone, body, kind, ...channel }));
  } catch (e) {
    // A rejected text (bad number, carrier opt-out) must not lose the enquiry or fail the webhook.
    console.error(`SMS to customer failed (${kind}):`, (e as Error).message);
    return false;
  }
  await recordOutbound(db, eng, enquiry.id, kind, enquiry.customerPhone, body, sid);
  return true;
}

/** Text the engineer themselves (alerts, digests, login codes). */
export async function sendEngineerSms(db: Db, p: Providers, eng: Engineer, kind: MessageKind, body: string, enquiryId: string | null = null): Promise<boolean> {
  let sid: string;
  try {
    ({ sid } = await p.messenger.send({ from: eng.businessNumber, to: eng.mobileNumber, body, kind }));
  } catch (e) {
    console.error(`SMS to engineer failed (${kind}):`, (e as Error).message);
    return false;
  }
  // Log-in codes are secrets: the history says one was sent, not what it was.
  await recordOutbound(db, eng, enquiryId, kind, eng.mobileNumber, kind === 'login_code' ? 'Log-in code' : body, sid);
  return true;
}

async function hasMessage(db: Db, engId: string, enquiryId: string, kind: MessageKind): Promise<boolean> {
  const rows = await withTenant(db, engId, (tx) =>
    tx.select({ id: messages.id }).from(messages).where(and(eq(messages.enquiryId, enquiryId), eq(messages.kind, kind))),
  );
  return rows.length > 0;
}

/**
 * Take this caller's one thank-you text for the day. Checked and marked in one go, before sending, so a repeated
 * webhook or two calls at once can't send two. False = they've already had it.
 */
async function claimAck(db: Db, engId: string, enquiryId: string, phone: string, now: Date): Promise<boolean> {
  return withTenant(db, engId, async (tx) => {
    const recent = await tx
      .select({ id: enquiries.id })
      .from(enquiries)
      .where(and(eq(enquiries.customerPhone, phone), isNotNull(enquiries.ackSentAt), gte(enquiries.ackSentAt, new Date(now.getTime() - DAY_MS))));
    if (recent.length) return false;
    await tx.update(enquiries).set({ ackSentAt: now }).where(eq(enquiries.id, enquiryId));
    return true;
  });
}

export function inboxLink(enquiryId?: string) {
  return `${config().APP_URL}/inbox${enquiryId ? `/${enquiryId}` : ''}`;
}

export function installLink(token: string) {
  return `${config().APP_URL}/i/${token}`;
}

/**
 * Instant customer acknowledgement (max one per phone per 24h), plus the postcode request,
 * install photo link and urgent alert to the engineer — each at most once per enquiry.
 */
export async function acknowledge(
  db: Db,
  p: Providers,
  eng: Engineer,
  enquiry: Enquiry,
  clock: Clock,
  opts: { variant?: 'ack' | 'missedCall' } = {},
): Promise<void> {
  const now = clock.now();
  const variant = opts.variant ?? 'ack';

  if (eng.settings.urgentAlert && enquiry.jobType === 'no_heat' && !(await hasMessage(db, eng.id, enquiry.id, 'urgent_alert'))) {
    const who = enquiry.customerName || enquiry.customerPhone || 'withheld number';
    const where = enquiry.outcode || 'postcode ?';
    await sendEngineerSms(db, p, eng, 'urgent_alert', render(eng, 'urgentAlert', { who, where, link: inboxLink(enquiry.id) }), enquiry.id);
  }

  if (enquiry.phoneKind !== 'mobile' || !enquiry.customerPhone) return;

  const askPostcode = variant === 'ack' && !enquiry.postcode && !(await hasMessage(db, eng.id, enquiry.id, 'postcode_request'));
  // boilerPhotos on: every boiler job gets the three-photo ask, unless photos are already in. Off: installs only, as before.
  const boilerPhotos = isFeatureOn(eng, 'boilerPhotos');
  const sendPhotoLink = boilerPhotos
    ? isBoilerJob(enquiry) && enquiry.photoKeys.length === 0 && !(await hasMessage(db, eng.id, enquiry.id, 'install_link'))
    : enquiry.jobType === 'install' && !enquiry.installAnswers && !(await hasMessage(db, eng.id, enquiry.id, 'install_link'));
  const photoText = () => render(eng, boilerPhotos ? 'photoLink' : 'installLink', { link: installLink(enquiry.installToken) });

  if (await claimAck(db, eng.id, enquiry.id, enquiry.customerPhone, now)) {
    // One text, not three: the thanks, plus the postcode request and photo link when needed.
    const parts = [render(eng, variant, { ackPhrase: ackPhrase(now, eng.settings) })];
    if (askPostcode) parts.push(render(eng, 'postcodeRequest'));
    if (sendPhotoLink) parts.push(photoText());
    // faultCodes on: a breakdown also asks for the code on the boiler and the make (one line).
    if (enquiry.jobType === 'no_heat' && isFeatureOn(eng, 'faultCodes')) parts.push(render(eng, 'faultCodeAsk'));
    const sent = await sendCustomerSms(db, p, eng, enquiry, variant === 'ack' ? 'ack' : 'missed_call', parts.join(' '));
    if (sent) {
      await withTenant(db, eng.id, async (tx) => {
        // Note what the combined text covered, so it isn't sent again on its own.
        const included = [...(askPostcode ? ['postcode_request' as const] : []), ...(sendPhotoLink ? ['install_link' as const] : [])];
        for (const kind of included) {
          await tx.insert(messages).values({ engineerId: eng.id, enquiryId: enquiry.id, direction: 'out', kind, toNumber: enquiry.customerPhone!, fromNumber: eng.businessNumber, body: '(included in the first text)' });
        }
      });
      return;
    }
    // Nothing went (rejected, or they've asked for no texts): put it back as it was.
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ ackSentAt: enquiry.ackSentAt }).where(eq(enquiries.id, enquiry.id)));
  }

  // Already thanked recently: don't pester them again – only a newly needed photo link goes out.
  if (sendPhotoLink) {
    await sendCustomerSms(db, p, eng, enquiry, 'install_link', photoText());
  }
}
