import { and, eq, gte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { callLogs, enquiries, type Engineer } from '@/db/schema';
import { jobTypeFromDigit, isJobType } from '@/domain/jobs';
import { normalisePhone, storedPhone } from '@/domain/phone';
import { ackPhrase, type Clock } from '@/domain/time';
import { awayLabel, callStatus, isAway } from '@/domain/availability';
import type { Providers } from '@/providers';
import { recordingKeyFromUrl } from '@/providers/fake/transcriber';
import { keepRecording, recordingKeyFromSid } from '@/providers/twilio/recordings';
import { sleep } from '@/providers/twilio/client';
import { isFeatureOn } from './features';
import { applyReading } from './reading';
import { acknowledge, createOrAttachEnquiry, enrichEnquiry, findEngineerById, findEngineerByNumber, getEnquiry, markEventProcessed, onceEvent } from './enquiries';

export type Query = Record<string, string | undefined>;
export type VoiceHandler = (db: Db, p: Providers, form: URLSearchParams, clock: Clock, query?: Query) => Promise<string>;

// ---------- TwiML builder ----------

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
export const say = (text: string) => `<Say>${esc(text)}</Say>`;
export const response = (...parts: string[]) => `<?xml version="1.0" encoding="UTF-8"?><Response>${parts.join('')}</Response>`;
const HANGUP = '<Hangup/>';

/**
 * Real calls only: a British voice, and the gas emergency number read out digit by digit. The words don't change.
 * https://www.twilio.com/docs/voice/twiml/say/text-speech
 */
export function britishVoice(xml: string): string {
  return xml
    .replaceAll('<Say>', '<Say voice="Polly.Amy" language="en-GB">')
    .replaceAll('0800 111 999', '<say-as interpret-as="telephone">0800 111 999</say-as>');
}

const NOT_IN_SERVICE = response(say('This number is not in service.'), HANGUP);

function menuTwiml(eng: Engineer, attempt: number, now: Date): string {
  const first = eng.branding.ownerFirstName || 'The engineer';
  const text =
    `Thanks for calling ${eng.businessName}. ` +
    `If you smell gas, hang up and call 0800 111 999 now. ` +
    (isAway(now, eng.settings) ? `${first} is away until ${awayLabel(eng.settings)}. ` : `${first} is on a job. `) +
    `Press 1 for no heating or a leak, 2 for a service or landlord certificate, or 3 for a new boiler or anything else.`;
  return response(
    `<Gather numDigits="1" timeout="6" action="/api/voice/menu?attempt=${attempt}" method="POST">${say(text)}</Gather>`,
    `<Redirect method="POST">/api/voice/menu?attempt=${attempt}</Redirect>`,
  );
}

/** Twilio only writes down messages under 120 seconds, so with `later` transcripts the longest is 115. */
function recordTwiml(jobType: string | null, askCode = false, later = false): string {
  const action = `/api/voice/recording${jobType ? `?job=${jobType}` : ''}`;
  const code = askCode ? ' If your boiler is showing a code, say it and the make – it helps us bring the right parts.' : '';
  return response(
    say(`Your message will be recorded. Please say your name, your postcode, and briefly what's wrong, after the tone.${code}`),
    `<Record maxLength="${later ? 115 : 120}" playBeep="true" action="${esc(action)}" method="POST"${later ? ' transcribe="true" transcribeCallback="/api/voice/transcription" recordingStatusCallback="/api/voice/recording-ready"' : ''}/>`,
    say('Sorry, we did not get a message. Goodbye.'),
    HANGUP,
  );
}

// ---------- helpers ----------

async function engineerFor(db: Db, form: URLSearchParams): Promise<Engineer | null> {
  const to = form.get('To') ?? '';
  return findEngineerByNumber(db, to);
}

async function getCallLog(db: Db, engId: string, callSid: string) {
  const [row] = await withTenant(db, engId, (tx) => tx.select().from(callLogs).where(eq(callLogs.callSid, callSid)));
  return row ?? null;
}

/** Child (screening) legs don't carry the business number in To, so look the parent call up across tenants by sid. */
async function engineerForCall(db: Db, callSid: string): Promise<Engineer | null> {
  if (!callSid) return null;
  // Deliberately outside withTenant: the owner connection bypasses RLS, and the lookup is by provider call sid only.
  const [row] = await db.select({ engineerId: callLogs.engineerId }).from(callLogs).where(eq(callLogs.callSid, callSid));
  return row ? findEngineerById(db, row.engineerId) : null;
}

/**
 * The caller's number. Some networks show the engineer's own mobile on a diverted call instead of the caller's; treat
 * that as withheld, so different customers aren't lumped together and he doesn't get texts meant for them.
 */
function callerOf(p: Providers, eng: Engineer, form: URLSearchParams): string {
  const from = form.get('From') ?? '';
  return p.telephony.real && eng.settings.divertCalls && normalisePhone(from) === eng.mobileNumber ? '' : from;
}

const RING_WINDOW_MS = 90_000;

/** Is the app ringing his mobile right now, and is this the very same call sent back by his phone's divert? */
async function alreadyRinging(db: Db, eng: Engineer, form: URLSearchParams, now: Date): Promise<'same-call' | 'other' | null> {
  const rows = await withTenant(db, eng.id, (tx) =>
    tx.select({ caller: callLogs.caller }).from(callLogs).where(gte(callLogs.ringingSince, new Date(now.getTime() - RING_WINDOW_MS))),
  );
  if (!rows.length) return null;
  const caller = storedPhone(form.get('From') ?? '');
  const diverted = normalisePhone(form.get('ForwardedFrom') ?? '') === eng.mobileNumber;
  return rows.some((r) => r.caller === caller && (caller !== null || diverted)) ? 'same-call' : 'other';
}

const stopRinging = (db: Db, engId: string, callSid: string) =>
  withTenant(db, engId, (tx) => tx.update(callLogs).set({ ringingSince: null }).where(eq(callLogs.callSid, callSid)));

// ---------- handlers ----------

export const handleIncoming: VoiceHandler = async (db, p, form, clock) => {
  const eng = await engineerFor(db, form);
  if (!eng) return NOT_IN_SERVICE;
  const callSid = form.get('CallSid') ?? '';
  const real = !!p.telephony.real;
  const ringing = real ? await alreadyRinging(db, eng, form, clock.now()) : null;
  // Our own call to his mobile, diverted straight back here by his network: sound busy, and it's not a missed call.
  if (real && (ringing === 'same-call' || normalisePhone(form.get('From') ?? '') === eng.businessNumber)) {
    await markEventProcessed(db, `status:${callSid}`);
    return response('<Reject reason="busy"/>');
  }
  const divertedFromHim = real && normalisePhone(form.get('ForwardedFrom') ?? '') === eng.mobileNumber;
  await withTenant(db, eng.id, (tx) =>
    tx.insert(callLogs).values({ engineerId: eng.id, callSid, kind: 'inbound', createdAt: clock.now() }).onConflictDoNothing(),
  );
  if (callStatus(clock.now(), eng.settings).ringThrough && !divertedFromHim && !ringing) {
    if (real) await withTenant(db, eng.id, (tx) => tx.update(callLogs).set({ caller: storedPhone(form.get('From') ?? ''), ringingSince: clock.now() }).where(eq(callLogs.callSid, callSid)));
    return response(
      `<Dial timeout="${eng.settings.ringSeconds}" action="/api/voice/after-dial" method="POST"><Number url="/api/voice/screen">${esc(eng.mobileNumber)}</Number></Dial>`,
    );
  }
  return menuTwiml(eng, 1, clock.now());
};

export const handleScreen: VoiceHandler = async (db, p, form) => {
  const eng = await engineerForCall(db, form.get('ParentCallSid') ?? '');
  const name = eng?.businessName ?? 'Business';
  return response(
    `<Gather numDigits="1" timeout="5" action="/api/voice/screen-result" method="POST">${say(`${name} enquiry, press any key to take it.`)}</Gather>`,
    HANGUP,
  );
};

export const handleScreenResult: VoiceHandler = async (db, p, form) => {
  const parent = form.get('ParentCallSid') ?? '';
  const eng = await engineerForCall(db, parent);
  if (eng && form.get('Digits')) {
    await withTenant(db, eng.id, (tx) => tx.update(callLogs).set({ answeredLive: true }).where(eq(callLogs.callSid, parent)));
    return response();
  }
  return response(HANGUP);
};

export const handleAfterDial: VoiceHandler = async (db, p, form, clock) => {
  const eng = await engineerFor(db, form);
  if (!eng) return NOT_IN_SERVICE;
  await stopRinging(db, eng.id, form.get('CallSid') ?? '');
  const log = await getCallLog(db, eng.id, form.get('CallSid') ?? '');
  if (log?.answeredLive) return response(HANGUP);
  return menuTwiml(eng, 1, clock.now());
};

/** Once the caller is sent to voicemail, the Record action (not the status callback) owns creating the enquiry. */
async function markRecordStarted(db: Db, engId: string, callSid: string) {
  if (callSid) await withTenant(db, engId, (tx) => tx.update(callLogs).set({ recordStarted: true }).where(eq(callLogs.callSid, callSid)));
}

export const handleMenu: VoiceHandler = async (db, p, form, clock, query = {}) => {
  const eng = await engineerFor(db, form);
  if (!eng) return NOT_IN_SERVICE;
  const job = jobTypeFromDigit(form.get('Digits') ?? '');
  const attempt = Number(query.attempt ?? '1');
  if (!job && attempt < 2) return menuTwiml(eng, attempt + 1, clock.now());
  await markRecordStarted(db, eng.id, form.get('CallSid') ?? '');
  return recordTwiml(job, job === 'no_heat' && isFeatureOn(eng, 'faultCodes'), p.transcriber.later);
};

export const handleRecording: VoiceHandler = async (db, p, form, clock, query = {}) => {
  const eng = await engineerFor(db, form);
  if (!eng) return NOT_IN_SERVICE;
  const first = eng.branding.ownerFirstName || 'We';
  const goodbye = response(say(`Thanks, ${first} will call you back ${ackPhrase(clock.now(), eng.settings)}. Goodbye.`), HANGUP);
  // Real calls: hanging up on the beep still gives a recording a second long. That's a hang-up, not a message.
  const empty = !!p.telephony.real && Number(form.get('RecordingDuration') ?? '9') <= 1;
  const recordingSid = empty ? '' : form.get('RecordingSid') ?? '';
  const from = callerOf(p, eng, form);
  const callSid = form.get('CallSid') ?? '';
  const jobType = isJobType(query.job) ? query.job : null;
  const linkCall = (enquiryId: string) =>
    withTenant(db, eng.id, (tx) => tx.update(callLogs).set({ enquiryId }).where(eq(callLogs.callSid, callSid)));

  if (!recordingSid) {
    // Caller hung up before leaving a message: this is the missed call (status skips calls sent to voicemail).
    await onceEvent(db, `rec-none:${callSid}`, async () => {
      const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'missed_call', rawPhone: from, jobType }, clock);
      await linkCall(enquiry.id);
      await acknowledge(db, p, eng, await enrichEnquiry(db, p, eng, enquiry.id), clock, { variant: 'missedCall' });
    });
    return goodbye;
  }

  await onceEvent(db, `rec:${recordingSid}`, async () => {
    const url = form.get('RecordingUrl') ?? '';
    const transcript = await p.transcriber.transcribe(url);
    const { enquiry } = await createOrAttachEnquiry(
      db,
      eng,
      { source: 'call', rawPhone: from, jobType, text: transcript ?? undefined, recordingKey: recordingKeyFromUrl(url) ?? recordingKeyFromSid(recordingSid) ?? url },
      clock,
    );
    await linkCall(enquiry.id);
    // The words come later: text the caller now, while they're still holding the phone. Nothing new to read yet.
    if (p.transcriber.later) return acknowledge(db, p, eng, enquiry, clock);
    await enrichEnquiry(db, p, eng, enquiry.id);
    await acknowledge(db, p, eng, await applyReading(db, p, eng, enquiry.id, clock), clock);
  });
  return goodbye;
};

export const handleStatus: VoiceHandler = async (db, p, form, clock) => {
  const eng = await engineerFor(db, form);
  if (!eng) return response();
  const callSid = form.get('CallSid') ?? '';
  // However the call ended; anything else (ringing, in progress) isn't over yet.
  if (!['completed', 'no-answer', 'busy', 'canceled', 'failed'].includes(form.get('CallStatus') ?? 'completed')) return response();
  await onceEvent(db, `status:${callSid}`, async () => {
    await stopRinging(db, eng.id, callSid);
    let log = await getCallLog(db, eng.id, callSid);
    if (log?.recordStarted && !log.enquiryId && p.telephony.recordingGraceMs !== undefined) {
      // They got as far as the voicemail. If a message is coming it arrives within a moment; if they hung up before
      // the beep (or said nothing) Twilio sends nothing more, and it's a missed call like any other.
      await sleep(p.telephony.recordingGraceMs);
      log = await getCallLog(db, eng.id, callSid);
      if (log) log.recordStarted = false;
    }
    if (log?.answeredLive || log?.enquiryId || log?.recordStarted || log?.kind === 'bridge') return;
    const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'missed_call', rawPhone: callerOf(p, eng, form) }, clock);
    if (log) await withTenant(db, eng.id, (tx) => tx.update(callLogs).set({ enquiryId: enquiry.id }).where(eq(callLogs.callSid, callSid)));
    await acknowledge(db, p, eng, await enrichEnquiry(db, p, eng, enquiry.id), clock, { variant: 'missedCall' });
  });
  return response();
};

/** Real calls: the voicemail can be downloaded now. Keep our own copy. */
export const handleRecordingReady: VoiceHandler = async (db, p, form) => {
  const key = recordingKeyFromSid(form.get('RecordingSid') ?? '');
  if (key && !(await keepRecording(p.files, key))) console.warn('Voicemail not saved yet; it will be fetched when it’s played');
  return response();
};

/** Real calls: the words of a voicemail, a minute or so after it was left. Fills in the enquiry and sends any gas or big job alert. */
export const handleTranscription: VoiceHandler = async (db, p, form, clock) => {
  const callSid = form.get('CallSid') ?? '';
  const eng = await engineerForCall(db, callSid);
  const recordingSid = form.get('RecordingSid') ?? '';
  const text = form.get('TranscriptionStatus') === 'completed' ? (form.get('TranscriptionText') ?? '').trim() : '';
  if (!eng || !text || !recordingSid) return response();
  await onceEvent(db, `words:${recordingSid}`, async () => {
    const log = await getCallLog(db, eng.id, callSid);
    const had = log?.enquiryId ? await getEnquiry(db, eng.id, log.enquiryId) : null;
    let enquiry = had;
    if (had) {
      [enquiry] = await withTenant(db, eng.id, (tx) =>
        tx.update(enquiries).set({ transcript: had.transcript ? `${had.transcript}\n\n${text}` : text, updatedAt: clock.now() }).where(eq(enquiries.id, had.id)).returning(),
      );
    } else {
      ({ enquiry } = await createOrAttachEnquiry(db, eng, { source: 'call', rawPhone: callerOf(p, eng, form), text, recordingKey: recordingKeyFromSid(recordingSid) ?? undefined }, clock));
      await withTenant(db, eng.id, (tx) => tx.update(callLogs).set({ enquiryId: enquiry!.id }).where(eq(callLogs.callSid, callSid)));
    }
    await enrichEnquiry(db, p, eng, enquiry!.id);
    const read = await applyReading(db, p, eng, enquiry!.id, clock);
    // They've had their thank-you; this only adds the photo link if it turns out to be a boiler job he hasn't dealt with yet.
    if (read.status === 'open' && !read.callbackAt) await acknowledge(db, p, eng, read, clock);
  });
  return response();
};

/** Real calls: check it's really him before a customer is rung, not his voicemail or a divert. */
export const handleBridgeScreen: VoiceHandler = async (db, p, form, clock, query = {}) => {
  const q = new URLSearchParams({ enquiry: query.enquiry ?? '', engineer: query.engineer ?? '' });
  return response(
    `<Gather numDigits="1" timeout="10" action="${esc(`/api/voice/bridge-answer?${q}`)}" method="POST">${say('Press any key and we’ll ring your customer.')}</Gather>`,
    HANGUP,
  );
};

export const handleBridgeAnswer: VoiceHandler = async (db, p, form, clock, query = {}) => {
  const eng = query.engineer ? await findEngineerById(db, query.engineer) : null;
  if (!eng || !query.enquiry) return NOT_IN_SERVICE;
  const enquiry = await getEnquiry(db, eng.id, query.enquiry);
  if (!enquiry?.customerPhone) return response(say('Sorry, this customer has no number to call.'), HANGUP);
  const callSid = form.get('CallSid') ?? '';
  await withTenant(db, eng.id, async (tx) => {
    await tx.update(enquiries).set({ callbackAt: clock.now() }).where(and(eq(enquiries.id, enquiry.id)));
    if (callSid) {
      await tx
        .insert(callLogs)
        .values({ engineerId: eng.id, enquiryId: enquiry.id, callSid, kind: 'bridge', answeredLive: true, createdAt: clock.now() })
        .onConflictDoNothing();
    }
  });
  return response(`<Dial callerId="${esc(eng.businessNumber)}"><Number>${esc(enquiry.customerPhone)}</Number></Dial>`);
};

export const VOICE_HANDLERS: Record<string, VoiceHandler> = {
  incoming: handleIncoming,
  screen: handleScreen,
  'screen-result': handleScreenResult,
  'after-dial': handleAfterDial,
  menu: handleMenu,
  recording: handleRecording,
  'recording-ready': handleRecordingReady,
  transcription: handleTranscription,
  'bridge-screen': handleBridgeScreen,
  status: handleStatus,
  'bridge-answer': handleBridgeAnswer,
};
