'use server';

import { desc, eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getDb } from '@/db/client';
import { engineers, simOutbox } from '@/db/schema';
import { getProviders } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { readTwiml, type SimStep } from '@/lib/twiml-read';

async function origin() {
  const h = await headers();
  const host = h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? 'http';
  return `${proto}://${host}`;
}

async function post(path: string, params: Record<string, string>, now: string | null): Promise<string> {
  const res = await fetch(`${await origin()}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(now ? { 'x-sim-now': now } : {}) },
    body: new URLSearchParams(params),
    cache: 'no-store',
  });
  return res.text();
}

export interface SimResult { xml: string; steps: SimStep[] }

export async function simVoice(path: string, params: Record<string, string>, now: string | null): Promise<SimResult> {
  const xml = await post(path, params, now);
  return { xml, steps: readTwiml(xml) };
}

/** Pretend the caller spoke: store their words as the "recording", then hit the Record action like Twilio would. */
export async function simRecord(action: string, params: Record<string, string>, words: string, now: string | null): Promise<SimResult> {
  const db = await getDb();
  const recordingSid = `REsim_${crypto.randomUUID()}`;
  const url = await putFakeRecording(getProviders(db).files, recordingSid, words);
  return simVoice(action, { ...params, RecordingSid: recordingSid, RecordingUrl: url, RecordingDuration: '20' }, now);
}

export async function simSms(from: string, to: string, body: string, now: string | null): Promise<void> {
  await post('/api/sms/incoming', { From: from, To: to, Body: body, MessageSid: `SMsim_${crypto.randomUUID()}` }, now);
}

export async function simAnswerBridge(enquiryId: string, callerId: string, now: string | null): Promise<SimResult> {
  const db = await getDb();
  const [eng] = await db.select().from(engineers).where(eq(engineers.businessNumber, callerId));
  if (!eng) return { xml: '', steps: [{ type: 'say', text: 'Unknown engineer' }] };
  return simVoice(`/api/voice/bridge-answer?enquiry=${enquiryId}&engineer=${eng.id}`, { CallSid: `CAsim_${crypto.randomUUID()}` }, now);
}

export interface OutboxRow { id: string; kind: 'sms' | 'call'; payload: Record<string, unknown>; createdAt: string }

export async function listOutbox(): Promise<OutboxRow[]> {
  const db = await getDb();
  const rows = await db.select().from(simOutbox).orderBy(desc(simOutbox.createdAt)).limit(60);
  return rows.map((r) => ({ id: r.id, kind: r.kind, payload: r.payload, createdAt: r.createdAt.toISOString() }));
}

export async function clearOutbox(): Promise<void> {
  const db = await getDb();
  await db.delete(simOutbox);
}

export async function runCron(job: 'digest' | 'retention', now: string | null): Promise<string> {
  const res = await fetch(`${await origin()}/api/cron/${job}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.CRON_SECRET || 'dev-cron-secret'}`, ...(now ? { 'x-sim-now': now } : {}) },
    cache: 'no-store',
  });
  return res.text();
}
