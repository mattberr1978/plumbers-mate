import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { engineers, enquiries, jobUpdates, messages, surveys, routeStops, type Engineer, type Enquiry } from '@/db/schema';
import { conversionNote } from '@/domain/bigjob';
import type { SeenBefore } from '@/domain/repeat';
import { installCylinderNote, type InstallAnswersLike } from '@/domain/install-summary';
import { nextWorkdayAt, type Clock } from '@/domain/time';
import { travelBand, type TravelBand } from '@/domain/travel';
import { faultCopyText, faultLine, faultMeansNoHeat, findFaultCode, type FaultMatch } from '@/domain/fault-codes';
import type { EnquirySource, JobType, Outcome, PhoneKind } from '@/domain/types';
import type { Providers } from '@/providers';
import type { Flag } from '@/providers/types';
import { isFeatureOn } from './features';
import { findEngineerById, getEnquiry, sendCustomerSms } from './enquiries';
import { render } from './templates';
import { seenBefore } from './repeat';

export interface InboxRow {
  id: string;
  isNew: boolean;
  jobType: JobType | null;
  jobLabel: string;
  urgency: number;
  outcode: string | null;
  areaName: string | null;
  travelMinutes: number | null;
  band: TravelBand;
  name: string | null;
  phoneKind: PhoneKind;
  createdAt: Date;
  hasRecording: boolean;
  hasTranscript: boolean;
  photoCount: number;
  postcodeMissing: boolean;
  summary: string | null;
  flags: Flag[];
  /** A big job (new boiler etc.). Always false while the bigJobAlert feature is off. */
  bigJob: boolean;
  /** Shown on the job card when an old tank or back boiler is mentioned. */
  conversionNote: string | null;
  /** Earlier enquiries from the same number. Always null while the repeatCustomer feature is off. */
  seenBefore: SeenBefore | null;
  /** "Vaillant · F28 – failed to light… Likely: …". Always null while the faultCodes feature is off. */
  fault: string | null;
  /** A lockout / no-flame / low-pressure code: sorted with the no-heat jobs. Always false while faultCodes is off. */
  faultNoHeat: boolean;
  /** F1: came in on WhatsApp (only possible while the whatsapp feature is on). */
  whatsapp: boolean;
  /** N2 (withWaiting only): put off with Later, or called back and waiting for their photos – listed under Waiting on them. */
  waiting?: boolean;
}

export interface EnquiryFault { match: FaultMatch; line: string; copy: string; noHeat: boolean }

/** The fault code in what the customer said (voicemail, texts, web form), if any. Null while the faultCodes feature is off. */
export function enquiryFault(eng: Engineer, e: { transcript: string | null; boilerMake: string | null }): EnquiryFault | null {
  if (!isFeatureOn(eng, 'faultCodes')) return null;
  const match = findFaultCode(e.transcript, e.boilerMake);
  if (!match) return null;
  return { match, line: faultLine(match), copy: faultCopyText(match), noHeat: faultMeansNoHeat(match, e.transcript) };
}

const SOURCE_LABELS: Record<EnquirySource, string> = { missed_call: 'Missed call', call: 'Voicemail', sms: 'Text message', web_form: 'Website enquiry', manual: 'Added by you', whatsapp: 'WhatsApp message' };

/** What the job is, or failing that, how it came in – never "not sure". */
/** Short enough to fit one line on a phone. */
export const SHORT_JOB_LABELS: Record<JobType, string> = { no_heat: 'No heating', service_cert: 'Service or certificate', install: 'New boiler', plumbing: 'Plumbing', other: 'Other job' };

export function inboxLabel(jobType: JobType | null, source: EnquirySource): string {
  return jobType ? SHORT_JOB_LABELS[jobType] : SOURCE_LABELS[source];
}

/**
 * The open enquiries, most important first. `withWaiting` (N2 grouped Inbox) also lists the ones put off with Later
 * that aren't due back yet, and marks those and the ones called back and still waiting for photos as `waiting`.
 */
export async function listInbox(db: Db, engId: string, clock: Clock, opts: { withWaiting?: boolean } = {}): Promise<InboxRow[]> {
  const eng = await findEngineerById(db, engId);
  if (!eng) return [];
  const now = clock.now();
  const rows = await withTenant(db, engId, (tx) =>
    tx
      .select()
      .from(enquiries)
      .where(opts.withWaiting
        ? or(eq(enquiries.status, 'open'), eq(enquiries.status, 'snoozed'))
        : or(eq(enquiries.status, 'open'), and(eq(enquiries.status, 'snoozed'), sql`${enquiries.snoozedUntil} <= ${now}`))),
  );
  const waitingIds = opts.withWaiting ? await waitingOnThem(db, engId, rows, now) : new Set<string>();
  const bigJobsOn = isFeatureOn(eng, 'bigJobAlert');
  const seen = eng.lastSeenAt;
  const repeats = isFeatureOn(eng, 'repeatCustomer') ? await seenBefore(db, engId, rows) : new Map<string, SeenBefore>();
  const mapped = rows.map<InboxRow>((e) => {
    const fault = enquiryFault(eng, e);
    return {
      id: e.id,
      isNew: !seen || e.createdAt > seen,
      jobType: e.jobType,
      jobLabel: inboxLabel(e.jobType, e.source),
      urgency: e.urgency,
      outcode: e.outcode,
      areaName: e.areaName,
      travelMinutes: e.travelMinutes,
      band: travelBand(e.travelMinutes, eng.settings),
      name: e.customerName,
      phoneKind: e.phoneKind,
      createdAt: e.createdAt,
      hasRecording: !!e.recordingKey,
      hasTranscript: !!e.transcript,
      photoCount: e.photoKeys.length,
      postcodeMissing: !e.postcode,
      summary: e.summary,
      flags: bigJobsOn ? e.flags : e.flags.filter((f) => f !== 'big_job'),
      bigJob: bigJobsOn && e.flags.includes('big_job'),
      conversionNote: bigJobsOn ? (e.transcript ? conversionNote(e.transcript) : null) ?? (e.installAnswers ? installCylinderNote(e.installAnswers as InstallAnswersLike) : null) : null,
      seenBefore: repeats.get(e.id) ?? null,
      fault: fault?.line ?? null,
      faultNoHeat: !!fault?.noHeat,
      whatsapp: e.source === 'whatsapp',
      ...(opts.withWaiting ? { waiting: waitingIds.has(e.id) } : {}),
    };
  });
  // A mentioned gas smell always goes to the top, whatever option they pressed.
  // With big jobs on: big jobs come next (Gary's choice), then vulnerable / no-heat, then the rest. Their alerts are unchanged.
  const gas = (r: InboxRow) => Number(r.flags.includes('gas_smell'));
  const safety = (r: InboxRow) => Number(bigJobsOn && (r.flags.includes('vulnerable') || r.flags.includes('no_heat') || r.faultNoHeat));
  return mapped.sort(
    (a, b) =>
      gas(b) - gas(a) ||
      Number(b.bigJob) - Number(a.bigJob) ||
      safety(b) - safety(a) ||
      Number(b.isNew) - Number(a.isNew) ||
      a.urgency - b.urgency ||
      (a.travelMinutes ?? Infinity) - (b.travelMinutes ?? Infinity) ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

/** Put off with Later and not due back yet, or called back with the photo link sent and no photos in yet. */
async function waitingOnThem(db: Db, engId: string, rows: Enquiry[], now: Date): Promise<Set<string>> {
  const ids = new Set(rows.filter((e) => e.status === 'snoozed' && e.snoozedUntil && e.snoozedUntil > now).map((e) => e.id));
  const calledBack = rows.filter((e) => e.callbackAt && e.photoKeys.length === 0).map((e) => e.id);
  if (calledBack.length) {
    const asked = await withTenant(db, engId, (tx) => tx.selectDistinct({ id: messages.enquiryId }).from(messages)
      .where(and(inArray(messages.enquiryId, calledBack), eq(messages.kind, 'install_link'), isNotNull(messages.enquiryId))));
    for (const a of asked) if (a.id) ids.add(a.id);
  }
  return ids;
}

export async function markSeen(db: Db, engId: string, clock: Clock) {
  await db.update(engineers).set({ lastSeenAt: clock.now() }).where(eq(engineers.id, engId));
}

async function mustGet(db: Db, engId: string, id: string): Promise<Enquiry> {
  const e = await getEnquiry(db, engId, id);
  if (!e) throw new Error('Enquiry not found');
  return e;
}

async function update(db: Db, engId: string, id: string, values: Partial<typeof enquiries.$inferInsert>) {
  await mustGet(db, engId, id);
  await withTenant(db, engId, (tx) => tx.update(enquiries).set({ ...values, updatedAt: new Date() }).where(eq(enquiries.id, id)));
}

export async function closeEnquiry(db: Db, engId: string, id: string, outcome?: Outcome) {
  await update(db, engId, id, { status: 'done', outcome: outcome ?? null });
}

export async function reopenEnquiry(db: Db, engId: string, id: string) {
  await update(db, engId, id, { status: 'open', outcome: null, snoozedUntil: null });
}

export async function declineEnquiry(db: Db, p: Providers, eng: Engineer, id: string) {
  const e = await mustGet(db, eng.id, id);
  await sendCustomerSms(db, p, eng, e, 'decline', render(eng, 'decline'));
  await update(db, eng.id, id, { status: 'declined' });
}

export async function snoozeEnquiry(db: Db, engId: string, id: string, clock: Clock) {
  const eng = await findEngineerById(db, engId);
  if (!eng) throw new Error('Engineer not found');
  await update(db, engId, id, { status: 'snoozed', snoozedUntil: nextWorkdayAt(clock.now(), eng.settings) });
}

/** Ring the engineer's mobile, then connect them to the customer showing the business number. */
export async function callBack(db: Db, p: Providers, eng: Engineer, id: string) {
  const e = await mustGet(db, eng.id, id);
  if (!e.customerPhone) throw new Error('This customer has no number to call back');
  await p.telephony.startBridgedCall({ engineerMobile: eng.mobileNumber, customer: e.customerPhone, callerId: eng.businessNumber, enquiryId: e.id, engineerId: eng.id });
}

export async function canAccessFile(db: Db, engId: string, key: string): Promise<boolean> {
  return withTenant(db, engId, async (tx) => {
    const own = await tx
      .select({ id: enquiries.id })
      .from(enquiries)
      .where(or(eq(enquiries.recordingKey, key), sql`${key} = ANY(${enquiries.photoKeys})`))
      .limit(1);
    if (own.length) return true;
    // L1: photos the trades on a job (or Gary) posted as updates.
    const posted = await tx.select({ id: jobUpdates.id }).from(jobUpdates).where(sql`${key} = ANY(${jobUpdates.photoKeys})`).limit(1);
    if (posted.length) return true;
    // L3: the PDF or photos of a works order Gary added.
    const kept = await tx.select({ id: surveys.id }).from(surveys).where(sql`${key} = ANY(${surveys.fileKeys})`).limit(1);
    if (kept.length) return true;
    // RD: no-access photos on a route day.
    const route = await tx.select({ id: routeStops.id }).from(routeStops).where(sql`${key} = ANY(${routeStops.photoKeys})`).limit(1);
    return route.length > 0;
  });
}

