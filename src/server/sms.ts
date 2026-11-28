import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { messages, optOuts } from '@/db/schema';
import { storedPhone } from '@/domain/phone';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { acknowledge, createOrAttachEnquiry, enrichEnquiry, findEngineerByNumber, markEventProcessed } from './enquiries';
import { response } from './voice';

const STOP_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT']);

export async function handleInboundSms(db: Db, p: Providers, form: URLSearchParams, clock: Clock): Promise<string> {
  const empty = response();
  const eng = await findEngineerByNumber(db, form.get('To') ?? '');
  if (!eng) return empty;
  const sid = form.get('MessageSid') ?? '';
  if (!sid || !(await markEventProcessed(db, `sms:${sid}`))) return empty;

  const rawFrom = form.get('From') ?? '';
  const from = storedPhone(rawFrom) ?? rawFrom;
  const body = (form.get('Body') ?? '').trim();
  const now = clock.now();

  if (STOP_WORDS.has(body.toUpperCase())) {
    await withTenant(db, eng.id, async (tx) => {
      await tx.insert(optOuts).values({ engineerId: eng.id, phone: from }).onConflictDoNothing();
      await tx.insert(messages).values({ engineerId: eng.id, direction: 'in', kind: 'customer_reply', toNumber: eng.businessNumber, fromNumber: from, body, providerSid: sid, createdAt: now });
    });
    return empty;
  }

  const { enquiry, created } = await createOrAttachEnquiry(db, eng, { source: 'sms', rawPhone: rawFrom, text: body }, clock);
  await withTenant(db, eng.id, (tx) =>
    tx.insert(messages).values({ engineerId: eng.id, enquiryId: enquiry.id, direction: 'in', kind: 'customer_reply', toNumber: eng.businessNumber, fromNumber: from, body, providerSid: sid, createdAt: now }),
  );
  const enriched = await enrichEnquiry(db, p, eng, enquiry.id);
  if (created) await acknowledge(db, p, eng, enriched, clock);
  return empty;
}
