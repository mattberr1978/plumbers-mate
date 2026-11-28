import { and, eq, or, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { engineers, enquiries, type Engineer, type Enquiry } from '@/db/schema';
import { JOB_LABELS } from '@/domain/jobs';
import { nextWorkdayAt, type Clock } from '@/domain/time';
import { travelBand, type TravelBand } from '@/domain/travel';
import type { JobType, Outcome, PhoneKind } from '@/domain/types';
import type { Providers } from '@/providers';
import type { Flag } from '@/providers/types';
import { findEngineerById, getEnquiry, sendCustomerSms } from './enquiries';
import { render } from './templates';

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
}

export async function listInbox(db: Db, engId: string, clock: Clock): Promise<InboxRow[]> {
  const eng = await findEngineerById(db, engId);
  if (!eng) return [];
  const now = clock.now();
  const rows = await withTenant(db, engId, (tx) =>
    tx
      .select()
      .from(enquiries)
      .where(or(eq(enquiries.status, 'open'), and(eq(enquiries.status, 'snoozed'), sql`${enquiries.snoozedUntil} <= ${now}`))),
  );
  const seen = eng.lastSeenAt;
  const mapped = rows.map<InboxRow>((e) => ({
    id: e.id,
    isNew: !seen || e.createdAt > seen,
    jobType: e.jobType,
    jobLabel: e.jobType ? JOB_LABELS[e.jobType] : 'Not sure yet',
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
    flags: e.flags,
  }));
  return mapped.sort(
    (a, b) =>
      Number(b.isNew) - Number(a.isNew) ||
      a.urgency - b.urgency ||
      (a.travelMinutes ?? Infinity) - (b.travelMinutes ?? Infinity) ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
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
  await p.telephony.startBridgedCall({ engineerMobile: eng.mobileNumber, customer: e.customerPhone, callerId: eng.businessNumber, enquiryId: e.id });
}

export async function canAccessFile(db: Db, engId: string, key: string): Promise<boolean> {
  const rows = await withTenant(db, engId, (tx) =>
    tx
      .select({ id: enquiries.id })
      .from(enquiries)
      .where(or(eq(enquiries.recordingKey, key), sql`${key} = ANY(${enquiries.photoKeys})`))
      .limit(1),
  );
  return rows.length > 0;
}

