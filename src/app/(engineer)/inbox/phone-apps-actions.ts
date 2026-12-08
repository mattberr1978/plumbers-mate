'use server';

import { getDb } from '@/db/client';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { logSentViaPhone, type SentVia } from '@/server/sent-via';

/** E2: note on the enquiry that Gary used his own phone. Never blocks opening the app. */
export async function recordSentViaPhone(enquiryId: string | null, via: SentVia, kind: string, body: string): Promise<boolean> {
  try {
    const eng = await requireEngineer();
    if (!isFeatureOn(eng, 'phoneApps')) return false;
    if (!['messages', 'whatsapp', 'email', 'call'].includes(via)) return false;
    return await logSentViaPhone(await getDb(), eng, enquiryId, via, kind, body);
  } catch {
    return false;
  }
}
