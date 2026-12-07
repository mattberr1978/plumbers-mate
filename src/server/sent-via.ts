import { and, asc, eq } from 'drizzle-orm';
import { messages, type Engineer } from '@/db/schema';
import { withTenant, type Db } from '@/db/client';
import { getEnquiry } from './enquiries';

export type SentVia = 'messages' | 'whatsapp' | 'email' | 'call';
const LABEL: Record<SentVia, string> = { messages: 'Messages', whatsapp: 'WhatsApp', email: 'Email', call: 'Phone call' };

/** E2: note on the enquiry that Gary sent/called from his own phone. Not tracked – we only know he tapped. */
export async function logSentViaPhone(db: Db, eng: Engineer, enquiryId: string | null, via: SentVia, _kind: string, body: string): Promise<boolean> {
  if (!enquiryId) return false;
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) return false;
  await withTenant(db, eng.id, (tx) =>
    tx.insert(messages).values({ engineerId: eng.id, enquiryId, direction: 'out', kind: 'sent_via_phone', toNumber: e.customerPhone ?? '', fromNumber: 'own phone', body: `[${LABEL[via]}] ${body}`.slice(0, 2000) }),
  );
  return true;
}

export async function listSentViaPhone(db: Db, engId: string, enquiryId: string) {
  return withTenant(db, engId, (tx) =>
    tx.select().from(messages).where(and(eq(messages.enquiryId, enquiryId), eq(messages.kind, 'sent_via_phone'))).orderBy(asc(messages.createdAt)),
  );
}
