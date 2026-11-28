'use server';

import { desc, eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getDb } from '@/db/client';
import { engineers, simOutbox } from '@/db/schema';
import { getProviders } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { readTwiml, type SimStep } from '@/lib/twiml-read';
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

/** Always talk to our own app (never a Host header the caller controls). */
function origin() {
  return new URL(config().APP_URL).origin;
}

async function post(path: string, params: Record<string, string>, now: string | null): Promise<string> {
  const res = await fetch(`${origin()}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(now ? { 'x-sim-now': now } : {}) },
    body: new URLSearchParams(params),
    cache: 'no-store',
  });
  return res.text();
}

export interface SimResult { xml: string; steps: SimStep[] }

export async function simVoice(path: string, params: Record<string, string>, now: string | null): Promise<SimResult> {
  await requireAdmin();
  if (!path.startsWith('/api/voice/')) throw new Error('Bad path');
  const xml = await post(path, params, now);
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
  await post('/api/sms/incoming', { From: from, To: to, Body: body, MessageSid: `SMsim_${crypto.randomUUID()}` }, now);
}

export async function simAnswerBridge(enquiryId: string, callerId: string, now: string | null): Promise<SimResult> {
  await requireAdmin();
  const db = await getDb();
  const [eng] = await db.select().from(engineers).where(eq(engineers.businessNumber, callerId));
  if (!eng) return { xml: '', steps: [{ type: 'say', text: 'Unknown engineer' }] };
  return simVoice(`/api/voice/bridge-answer?enquiry=${enquiryId}&engineer=${eng.id}`, { CallSid: `CAsim_${crypto.randomUUID()}` }, now);
}

export interface OutboxRow { id: string; kind: 'sms' | 'call'; payload: Record<string, unknown>; createdAt: string }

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

export async function runCron(job: 'digest' | 'retention', now: string | null): Promise<string> {
  await requireAdmin();
  const res = await fetch(`${origin()}/api/cron/${job}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${config().CRON_SECRET}`, ...(now ? { 'x-sim-now': now } : {}) },
    cache: 'no-store',
  });
  return res.text();
}
