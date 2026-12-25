import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { eq } from 'drizzle-orm';
import { messages, optOuts, type Engineer } from '@/db/schema';
import { storedPhone } from '@/domain/phone';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { acknowledge, createOrAttachEnquiry, enrichEnquiry, findEngineerByNumber, getEnquiry, onceEvent } from './enquiries';
import { response } from './voice';
import { applyReading } from './reading';
import { claimReminderReply, linkReminderToEnquiry } from './reminders';
import { isYes } from '@/domain/reminders';
import { isChange } from '@/domain/rebook';
import { confirmPencilled, linkChangeToEnquiry, pencilledForReminder } from './rebook';
import { longDate } from '@/domain/gsr';
import { isFeatureOn } from './features';
import { answerRoundOffer } from './round-offers';

const STOP_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT']); // the same words Twilio acts on
const START_WORDS = new Set(['START', 'UNSTOP']);

export async function handleInboundSms(db: Db, p: Providers, form: URLSearchParams, clock: Clock): Promise<string> {
  const empty = response();
  const eng = await findEngineerByNumber(db, form.get('To') ?? '');
  if (!eng) return empty;
  const sid = form.get('MessageSid') ?? '';
  if (!sid) return empty;
  await onceEvent(db, `sms:${sid}`, () => processSms(db, p, eng, form, sid, clock));
  return empty;
}

/** First word, upper-case, punctuation removed: "Stop.", "stop please", "STOP!" all give STOP. */
const firstWord = (body: string) => (body.trim().split(/\s+/)[0] ?? '').replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();

/** STOP, Unsubscribe, Cancel… as the first word (also used for WhatsApp, F1). */
export const isStopMessage = (body: string) => STOP_WORDS.has(firstWord(body));

async function processSms(db: Db, p: Providers, eng: Engineer, form: URLSearchParams, sid: string, clock: Clock): Promise<void> {
  const rawFrom = form.get('From') ?? '';
  const from = storedPhone(rawFrom) ?? rawFrom;
  const body = (form.get('Body') ?? '').trim();
  const now = clock.now();

  if (isStopMessage(body)) {
    await withTenant(db, eng.id, async (tx) => {
      await tx.insert(optOuts).values({ engineerId: eng.id, phone: from }).onConflictDoNothing();
      await tx.insert(messages).values({ engineerId: eng.id, direction: 'in', kind: 'customer_reply', toNumber: eng.businessNumber, fromNumber: from, body, providerSid: sid, createdAt: now });
    });
    return;
  }

  // Someone who had said STOP texts START: Twilio lets them back in, so we do too.
  if (START_WORDS.has(body.toUpperCase().replace(/[^A-Z]/g, ''))) {
    const back = await withTenant(db, eng.id, (tx) => tx.delete(optOuts).where(eq(optOuts.phone, from)).returning());
    if (back.length) return;
  }

  // SR2: a reply to a round offer (YES, OTHER, 1/2, CALL) is dealt with there; anything else carries on as before.
  if (isFeatureOn(eng, 'serviceRounds') && (await answerRoundOffer(db, p, eng, from, body, sid, clock))) return;

  // A YES to a "your gas safety check is due" text becomes a service job for that property (R4).
  const reminder = isYes(body) ? await claimReminderReply(db, eng, from, clock) : null;
  // B4: YES to a visit Gary pencilled in confirms it – nothing new in the inbox. CHANGE lands in the inbox for a call back.
  const pencil = reminder ? await pencilledForReminder(db, eng, reminder) : null;
  if (reminder && pencil) return confirmPencilled(db, p, eng, reminder, pencil, from, body, sid, clock);
  const changeRem = !reminder && isChange(body) ? await claimReminderReply(db, eng, from, clock) : null;
  const change = changeRem ? await pencilledForReminder(db, eng, changeRem) : null;
  const { enquiry, created } = await createOrAttachEnquiry(db, eng, { source: 'sms', rawPhone: rawFrom, text: body, ...(reminder || change ? { jobType: 'service_cert' as const } : {}) }, clock);
  await withTenant(db, eng.id, (tx) =>
    tx.insert(messages).values({ engineerId: eng.id, enquiryId: enquiry.id, direction: 'in', kind: 'customer_reply', toNumber: eng.businessNumber, fromNumber: from, body, providerSid: sid, createdAt: now }),
  );
  await enrichEnquiry(db, p, eng, enquiry.id);
  let read = await applyReading(db, p, eng, enquiry.id, clock);
  if (reminder) {
    await linkReminderToEnquiry(db, eng, reminder.id, enquiry.id, reminder.propertyAddress, longDate(reminder.dueDate));
    read = (await getEnquiry(db, eng.id, enquiry.id)) ?? read;
  }
  if (changeRem && change) {
    await linkChangeToEnquiry(db, eng, changeRem, change, enquiry.id);
    read = (await getEnquiry(db, eng.id, enquiry.id)) ?? read;
  }
  if (created) await acknowledge(db, p, eng, read, clock);
}
