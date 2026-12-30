import type { Db } from '@/db/client';
import { fixedClock, systemClock, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { handleInboundSms } from './sms';
import { VOICE_HANDLERS } from './voice';
import { handleInboundWhatsApp } from './whatsapp';
import type { Photo } from './install';

/*
 * The phone simulator calls the same handlers Twilio's webhooks hit, but directly in-process,
 * so it works wherever the app runs without knowing its own web address.
 */

function clockFor(nowIso: string | null): Clock {
  return nowIso && !Number.isNaN(Date.parse(nowIso)) ? fixedClock(nowIso) : systemClock;
}

export async function simulateVoice(db: Db, p: Providers, path: string, params: Record<string, string>, nowIso: string | null): Promise<string> {
  const url = new URL(path, 'http://sim.local');
  const step = url.pathname.match(/^\/api\/voice\/([\w-]+)$/)?.[1];
  const handler = step ? VOICE_HANDLERS[step] : undefined;
  if (!handler) throw new Error(`${path} is not a voice step`);
  return handler(db, p, new URLSearchParams(params), clockFor(nowIso), Object.fromEntries(url.searchParams.entries()));
}

export async function simulateSms(db: Db, p: Providers, msg: { From: string; To: string; Body: string }, nowIso: string | null): Promise<void> {
  await handleInboundSms(db, p, new URLSearchParams({ ...msg, MessageSid: `SMsim_${crypto.randomUUID()}` }), clockFor(nowIso));
}

/** F1: the customer sends a WhatsApp message (words and optional photos). False when the whatsapp feature is off. */
export async function simulateWhatsApp(db: Db, p: Providers, msg: { From: string; To: string; Body: string; photos?: Photo[] }, nowIso: string | null): Promise<boolean> {
  return handleInboundWhatsApp(db, p, { from: msg.From, to: msg.To, body: msg.Body, photos: msg.photos, sid: `WAsim_${crypto.randomUUID()}` }, clockFor(nowIso));
}
