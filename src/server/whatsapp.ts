import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { enquiries, messages, optOuts, type Engineer } from '@/db/schema';
import { storedPhone } from '@/domain/phone';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { acknowledge, createOrAttachEnquiry, enrichEnquiry, findEngineerByNumber, onceEvent } from './enquiries';
import { applyReading } from './reading';
import { isFeatureOn } from './features';
import { storePhotos, validatePhotos, type Photo } from './install';
import { isStopMessage } from './sms';

/**
 * F1: a WhatsApp message from a customer. For now this only comes from the phone simulator (fake provider) –
 * there is no real WhatsApp/Meta connection. It becomes an enquiry like a text (source 'whatsapp'), any photos
 * are attached, and replies to it go out marked as WhatsApp (see sendCustomerSms).
 */
export interface WhatsAppIn { from: string; to: string; body: string; photos?: Photo[]; sid: string }

/** Returns false (and does nothing) when the number isn't an engineer's or the whatsapp feature is off for them. */
export async function handleInboundWhatsApp(db: Db, p: Providers, msg: WhatsAppIn, clock: Clock): Promise<boolean> {
  const eng = await findEngineerByNumber(db, msg.to);
  if (!eng || !isFeatureOn(eng, 'whatsapp')) return false;
  // Check the photos before anything is saved, so a bad file doesn't leave half an enquiry behind.
  const photos = validatePhotos(msg.photos ?? [], 0);
  await onceEvent(db, `wa:${msg.sid}`, () => processWhatsApp(db, p, eng, msg, photos, clock));
  return true;
}

async function processWhatsApp(db: Db, p: Providers, eng: Engineer, msg: WhatsAppIn, photos: Photo[], clock: Clock): Promise<void> {
  const from = storedPhone(msg.from) ?? msg.from;
  const body = msg.body.trim();
  const now = clock.now();
  const inbound = { engineerId: eng.id, direction: 'in' as const, kind: 'customer_reply' as const, toNumber: eng.businessNumber, fromNumber: from, body, providerSid: msg.sid, createdAt: now };

  if (isStopMessage(body)) {
    await withTenant(db, eng.id, async (tx) => {
      await tx.insert(optOuts).values({ engineerId: eng.id, phone: from }).onConflictDoNothing();
      await tx.insert(messages).values(inbound);
    });
    return;
  }

  const { enquiry, created } = await createOrAttachEnquiry(db, eng, { source: 'whatsapp', rawPhone: msg.from, text: body }, clock);
  const keep = validatePhotos(photos, enquiry.photoKeys.length); // still at most 6 photos on one enquiry
  await withTenant(db, eng.id, (tx) => tx.insert(messages).values({ ...inbound, enquiryId: enquiry.id }));
  if (keep.length) {
    const keys = await storePhotos(db, p, enquiry, keep);
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ photoKeys: [...enquiry.photoKeys, ...keys] }).where(eq(enquiries.id, enquiry.id)));
  }
  await enrichEnquiry(db, p, eng, enquiry.id);
  const read = await applyReading(db, p, eng, enquiry.id, clock);
  if (created) await acknowledge(db, p, eng, read, clock);
}
