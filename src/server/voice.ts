import { and, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { callLogs, enquiries, type Engineer } from '@/db/schema';
import { jobTypeFromDigit, isJobType } from '@/domain/jobs';
import { ackPhrase, type Clock } from '@/domain/time';
import { awayLabel, callStatus, isAway } from '@/domain/availability';
import type { Providers } from '@/providers';
import { recordingKeyFromUrl } from '@/providers/fake/transcriber';
import { isFeatureOn } from './features';
import { applyReading } from './reading';
import { acknowledge, createOrAttachEnquiry, enrichEnquiry, findEngineerById, findEngineerByNumber, getEnquiry, onceEvent } from './enquiries';

export type Query = Record<string, string | undefined>;
export type VoiceHandler = (db: Db, p: Providers, form: URLSearchParams, clock: Clock, query?: Query) => Promise<string>;

// ---------- TwiML builder ----------

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
export const say = (text: string) => `<Say>${esc(text)}</Say>`;
export const response = (...parts: string[]) => `<?xml version="1.0" encoding="UTF-8"?><Response>${parts.join('')}</Response>`;
const HANGUP = '<Hangup/>';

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

function recordTwiml(jobType: string | null, askCode = false): string {
  const action = `/api/voice/recording${jobType ? `?job=${jobType}` : ''}`;
  const code = askCode ? ' If your boiler is showing a code, say it and the make – it helps us bring the right parts.' : '';
  return response(
    say(`Your message will be recorded. Please say your name, your postcode, and briefly what's wrong, after the tone.${code}`),
    `<Record maxLength="120" playBeep="true" action="${esc(action)}" method="POST"/>`,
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

// ---------- handlers ----------

export const handleIncoming: VoiceHandler = async (db, p, form, clock) => {
  const eng = await engineerFor(db, form);
  if (!eng) return NOT_IN_SERVICE;
  const callSid = form.get('CallSid') ?? '';
  await withTenant(db, eng.id, (tx) =>
    tx.insert(callLogs).values({ engineerId: eng.id, callSid, kind: 'inbound', createdAt: clock.now() }).onConflictDoNothing(),
  );
  if (callStatus(clock.now(), eng.settings).ringThrough) {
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
  return recordTwiml(job, job === 'no_heat' && isFeatureOn(eng, 'faultCodes'));
};

export const handleRecording: VoiceHandler = async (db, p, form, clock, query = {}) => {
  const eng = await engineerFor(db, form);
  if (!eng) return NOT_IN_SERVICE;
  const first = eng.branding.ownerFirstName || 'We';
  const goodbye = response(say(`Thanks, ${first} will call you back ${ackPhrase(clock.now(), eng.settings)}. Goodbye.`), HANGUP);
  const recordingSid = form.get('RecordingSid') ?? '';
  const callSid = form.get('CallSid') ?? '';
  const jobType = isJobType(query.job) ? query.job : null;
  const linkCall = (enquiryId: string) =>
    withTenant(db, eng.id, (tx) => tx.update(callLogs).set({ enquiryId }).where(eq(callLogs.callSid, callSid)));

  if (!recordingSid) {
    // Caller hung up before leaving a message: this is the missed call (status skips calls sent to voicemail).
    await onceEvent(db, `rec-none:${callSid}`, async () => {
      const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'missed_call', rawPhone: form.get('From') ?? '', jobType }, clock);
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
      { source: 'call', rawPhone: form.get('From') ?? '', jobType, text: transcript ?? undefined, recordingKey: recordingKeyFromUrl(url) ?? url },
      clock,
    );
    await linkCall(enquiry.id);
    await enrichEnquiry(db, p, eng, enquiry.id);
    await acknowledge(db, p, eng, await applyReading(db, p, eng, enquiry.id, clock), clock);
  });
  return goodbye;
};

export const handleStatus: VoiceHandler = async (db, p, form, clock) => {
  const eng = await engineerFor(db, form);
  if (!eng) return response();
  const callSid = form.get('CallSid') ?? '';
  if ((form.get('CallStatus') ?? 'completed') !== 'completed' && form.get('CallStatus') !== 'no-answer' && form.get('CallStatus') !== 'busy') {
    return response();
  }
  await onceEvent(db, `status:${callSid}`, async () => {
    const log = await getCallLog(db, eng.id, callSid);
    if (log?.answeredLive || log?.enquiryId || log?.recordStarted || log?.kind === 'bridge') return;
    const { enquiry } = await createOrAttachEnquiry(db, eng, { source: 'missed_call', rawPhone: form.get('From') ?? '' }, clock);
    if (log) await withTenant(db, eng.id, (tx) => tx.update(callLogs).set({ enquiryId: enquiry.id }).where(eq(callLogs.callSid, callSid)));
    await acknowledge(db, p, eng, await enrichEnquiry(db, p, eng, enquiry.id), clock, { variant: 'missedCall' });
  });
  return response();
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
  status: handleStatus,
  'bridge-answer': handleBridgeAnswer,
};
