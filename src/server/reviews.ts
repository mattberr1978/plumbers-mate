import { and, eq, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { engineers, reviewRequests, type Engineer } from '@/db/schema';
import { nextMorning10, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { getEnquiry, sendCustomerSms } from './enquiries';
import { isFeatureOn } from './features';

/** Wording of the review text (assumed – see backlog B1). */
export function reviewText(business: string, link: string): string {
  return `Thanks for choosing ${business}. If you've a minute, a quick Google review really helps a local engineer: ${link}`;
}

/**
 * Called when the engineer taps Done. Queues one review text for 10:00 London the next morning.
 * Nothing is queued when the feature is off, no review link is set, or the number is withheld/not a mobile.
 * The (engineer, phone) key means a customer is only ever asked once, however many jobs they book.
 */
export async function scheduleReviewRequest(db: Db, eng: Engineer, enquiryId: string, clock: Clock): Promise<boolean> {
  if (!isFeatureOn(eng, 'reviewRequest') || !eng.settings.reviewLink) return false;
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e || e.phoneKind !== 'mobile' || !e.customerPhone) return false;
  const rows = await withTenant(db, eng.id, (tx) =>
    tx
      .insert(reviewRequests)
      .values({ engineerId: eng.id, phone: e.customerPhone!, enquiryId: e.id, dueAt: nextMorning10(clock.now()) })
      .onConflictDoNothing()
      .returning(),
  );
  return rows.length > 0;
}

/** Cron job: send review texts that are due. Safe to run as often as you like. Returns texts sent. */
export async function runReviewRequests(db: Db, p: Providers, clock: Clock): Promise<number> {
  const now = clock.now();
  let sent = 0;
  for (const eng of await db.select().from(engineers)) {
    const link = eng.settings.reviewLink;
    if (!isFeatureOn(eng, 'reviewRequest') || !link) continue;
    const due = await withTenant(db, eng.id, (tx) =>
      tx.select().from(reviewRequests).where(and(eq(reviewRequests.status, 'pending'), lte(reviewRequests.dueAt, now))),
    );
    for (const r of due) {
      // Claim it first, so two overlapping cron runs can't both send.
      const claimed = await withTenant(db, eng.id, (tx) =>
        tx
          .update(reviewRequests)
          .set({ status: 'skipped', sentAt: now })
          .where(and(eq(reviewRequests.phone, r.phone), eq(reviewRequests.status, 'pending')))
          .returning(),
      );
      if (!claimed.length || !r.enquiryId) continue;
      const e = await getEnquiry(db, eng.id, r.enquiryId);
      if (!e) continue;
      if (e.status !== 'done') continue; // reopened or changed since: don't ask
      if (await sendCustomerSms(db, p, eng, e, 'review_request', reviewText(eng.businessName, link))) {
        await withTenant(db, eng.id, (tx) => tx.update(reviewRequests).set({ status: 'sent' }).where(eq(reviewRequests.phone, r.phone)));
        sent++;
      }
    }
  }
  return sent;
}
