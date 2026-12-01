'use server';

import { runReviewRequests } from '@/server/reviews';
import { desc, eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getDb } from '@/db/client';
import { engineers, simOutbox } from '@/db/schema';
import { getProviders } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { readTwiml, type SimStep } from '@/lib/twiml-read';
import { simulateSms, simulateVoice } from '@/server/sim';
import { runDigest, runRetention } from '@/server/digest';
import { fixedClock, systemClock } from '@/domain/time';
import { statusLabel } from '@/domain/availability';
import { isAdminAuthorized } from '@/lib/admin-auth';
import { config } from '@/config';

/**
 * Server actions can be invoked by POSTing to any page, so the /admin middleware alone doesn't
 * protect them: every action re-checks the admin password and only runs in demo mode.
 */
async function requireAdmin() {
  const c = config();
  if (c.PROVIDERS !== 'fake') throw new Error('The phone simulator only runs in demo mode');
  if (!isAdminAuthorized((await headers()).get('authorization'), c.ADMIN_PASSWORD)) throw new Error('Not authorised');
}

export interface SimResult { xml: string; steps: SimStep[] }

export async function simVoice(path: string, params: Record<string, string>, now: string | null): Promise<SimResult> {
  await requireAdmin();
  const db = await getDb();
  const xml = await simulateVoice(db, getProviders(db), path, params, now);
  return { xml, steps: readTwiml(xml) };
}

/** Pretend the caller spoke: store their words as the "recording", then hit the Record action like Twilio would. */
export async function simRecord(action: string, params: Record<string, string>, words: string, now: string | null): Promise<SimResult> {
  await requireAdmin();
  const db = await getDb();
  const recordingSid = `REsim_${crypto.randomUUID()}`;
  const url = await putFakeRecording(getProviders(db).files, recordingSid, words);
  return simVoice(action, { ...params, RecordingSid: recordingSid, RecordingUrl: url, RecordingDuration: '20' }, now);
}

/** Voice mode: the caller's real microphone audio plus the browser's transcript of it. */
export async function simRecordAudio(form: FormData): Promise<SimResult> {
  await requireAdmin();
  const action = String(form.get('action') ?? '');
  const params = JSON.parse(String(form.get('params') ?? '{}')) as Record<string, string>;
  const words = String(form.get('words') ?? '');
  const now = (form.get('now') as string | null) || null;
  const audio = form.get('audio');
  const db = await getDb();
  const recordingSid = `REsim_${crypto.randomUUID()}`;
  const recording =
    audio instanceof File && audio.size > 0
      ? { data: new Uint8Array(await audio.arrayBuffer()), contentType: audio.type || 'audio/webm' }
      : undefined;
  const url = await putFakeRecording(getProviders(db).files, recordingSid, words, recording);
  return simVoice(action, { ...params, RecordingSid: recordingSid, RecordingUrl: url, RecordingDuration: String(form.get('seconds') ?? '0') }, now);
}

export async function simSms(from: string, to: string, body: string, now: string | null): Promise<void> {
  await requireAdmin();
  const db = await getDb();
  await simulateSms(db, getProviders(db), { From: from, To: to, Body: body }, now);
}

export async function simAnswerBridge(enquiryId: string, callerId: string, now: string | null): Promise<SimResult> {
  await requireAdmin();
  const db = await getDb();
  const [eng] = await db.select().from(engineers).where(eq(engineers.businessNumber, callerId));
  if (!eng) return { xml: '', steps: [{ type: 'say', text: 'Unknown engineer' }] };
  return simVoice(`/api/voice/bridge-answer?enquiry=${enquiryId}&engineer=${eng.id}`, { CallSid: `CAsim_${crypto.randomUUID()}` }, now);
}

export interface OutboxRow { id: string; kind: 'sms' | 'call' | 'email'; payload: Record<string, unknown>; createdAt: string }

export async function listOutbox(): Promise<OutboxRow[]> {
  await requireAdmin();
  const db = await getDb();
  const rows = await db.select().from(simOutbox).orderBy(desc(simOutbox.createdAt)).limit(60);
  return rows.map((r) => ({ id: r.id, kind: r.kind, payload: r.payload, createdAt: r.createdAt.toISOString() }));
}

export async function clearOutbox(): Promise<void> {
  await requireAdmin();
  const db = await getDb();
  await db.delete(simOutbox);
}

export async function runCron(job: 'digest' | 'retention' | 'reviews', now: string | null): Promise<string> {
  await requireAdmin();
  const db = await getDb();
  const p = getProviders(db);
  const clock = now ? fixedClock(now) : systemClock;
  if (job === 'digest') return `Digest: ${await runDigest(db, p, clock)} sent`;
  if (job === 'reviews') return `Reviews: ${await runReviewRequests(db, p, clock)} sent`;
  return `Retention: ${await runRetention(db, p, clock)} files deleted`;
}

/** The selected engineer's call status at the pretend time, e.g. "Calls ring you until 7pm". */
export async function simCallStatus(engineerId: string, now: string | null): Promise<string> {
  await requireAdmin();
  const db = await getDb();
  const [eng] = await db.select().from(engineers).where(eq(engineers.id, engineerId));
  return eng ? statusLabel(now ? new Date(now) : new Date(), eng.settings).text : '';
}
