import { and, count, desc, eq, gte, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { engineers, referralLeads, type Engineer, type ReferralLead } from '@/db/schema';
import {
  LEADS_MAX_PER_HOUR, LEADS_MAX_PER_PHONE_PER_DAY, STATUSES, TRADES, asSource, validSlug, type LeadStatus,
} from '@/domain/referrals';
import { phoneKind, storedPhone } from '@/domain/phone';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { config } from '@/config';
import { isOptedOut, findEngineerBySlug } from './enquiries';
import { isFeatureOn } from './features';

/** Confirmation texts come from Matt's own number, not any engineer's. Assumed: a demo-range number until a real one is bought. */
export const PLATFORM_NUMBER = '+447700900000';

export interface LeadInput { name: string; phone: string; trade: string; postcode?: string; ref: string | null; source: string; website?: string }
export type LeadResult = { ok: true } | { ok: false; errors: Record<string, string> };

/** The engineer a ?ref= points at, only if the link is well formed and they have Referral rewards on. */
export async function referrerFor(db: Db, ref: string | null | undefined): Promise<Engineer | null> {
  if (!validSlug(ref)) return null;
  const eng = await findEngineerBySlug(db, ref);
  return eng && isFeatureOn(eng, 'referrals') ? eng : null;
}

export async function captureLead(db: Db, p: Providers, input: LeadInput, clock: Clock): Promise<LeadResult> {
  if (input.website && input.website.trim()) return { ok: true }; // honeypot: look successful, store nothing
  const errors: Record<string, string> = {};
  const name = input.name.trim().slice(0, 80);
  if (!name) errors.name = 'Please put your name';
  const phone = phoneKind(input.phone) === 'mobile' ? storedPhone(input.phone) : null;
  if (!phone) errors.phone = 'Please put your mobile number';
  const trade = (TRADES as readonly string[]).includes(input.trade) ? input.trade : 'Other';
  if (Object.keys(errors).length || !phone) return { ok: false, errors };

  const now = clock.now();
  const [{ n: hour }] = await db.select({ n: count() }).from(referralLeads).where(gte(referralLeads.createdAt, new Date(now.getTime() - 3_600_000)));
  const [{ n: day }] = await db.select({ n: count() }).from(referralLeads).where(and(eq(referralLeads.phone, phone), gte(referralLeads.createdAt, new Date(now.getTime() - 86_400_000))));
  if (hour >= LEADS_MAX_PER_HOUR || day >= LEADS_MAX_PER_PHONE_PER_DAY) {
    console.warn('Referral lead cap reached: lead ignored');
    return { ok: true };
  }

  // A well-formed ref that matches nobody is ignored; the lead is still saved. (Admin sees the referrer even if the flag was switched off later.)
  const referrer = validSlug(input.ref) ? await findEngineerBySlug(db, input.ref) : null;
  const [user] = await db.select({ id: engineers.id }).from(engineers).where(or(eq(engineers.mobileNumber, phone), eq(engineers.businessNumber, phone)));
  const self = !!referrer && (referrer.mobileNumber === phone || referrer.businessNumber === phone);
  const [recentText] = await db.select({ id: referralLeads.id }).from(referralLeads)
    .where(and(eq(referralLeads.phone, phone), gte(referralLeads.textedAt, new Date(now.getTime() - 86_400_000))));

  const [lead] = await db.insert(referralLeads).values({
    referrerId: referrer?.id ?? null, name, phone, trade, postcode: input.postcode?.trim().slice(0, 10) || null,
    source: referrer ? asSource(input.source) : 'direct', selfReferral: self, alreadyUser: !!user, createdAt: now,
  }).returning();

  // One thank-you text, never to someone who has opted out of the referrer's texts, never twice in a day.
  const optedOut = referrer ? await isOptedOut(db, referrer.id, phone) : false;
  if (!recentText && !optedOut) {
    const first = name.split(/\s+/)[0];
    try {
      await p.messenger.send({ from: config().TWILIO_NUMBER || PLATFORM_NUMBER, to: phone, body: `Thanks ${first} – Matt from Plumbers Mate will be in touch. Reply STOP any time.` });
      await db.update(referralLeads).set({ textedAt: now }).where(eq(referralLeads.id, lead.id));
    } catch (e) {
      console.error('Referral confirmation text failed:', (e as Error).message);
    }
  }
  return { ok: true };
}

/** What the introducing engineer sees: first name and trade, never a phone. Self-referrals and existing users aren't theirs to be rewarded for. */
export async function listMyReferrals(db: Db, engId: string): Promise<{ name: string; trade: string; status: string; rewardGiven: boolean; createdAt: Date }[]> {
  const rows = await db.select().from(referralLeads)
    .where(and(eq(referralLeads.referrerId, engId), eq(referralLeads.selfReferral, false), eq(referralLeads.alreadyUser, false)))
    .orderBy(desc(referralLeads.createdAt));
  return rows.map((r) => ({ name: r.name.split(/\s+/)[0], trade: r.trade, status: r.status, rewardGiven: !!r.rewardGivenAt, createdAt: r.createdAt }));
}

export interface AdminLead extends ReferralLead { referrerName: string | null }
export async function listAllLeads(db: Db): Promise<AdminLead[]> {
  const rows = await db.select({ l: referralLeads, b: engineers.businessName }).from(referralLeads)
    .leftJoin(engineers, eq(engineers.id, referralLeads.referrerId)).orderBy(desc(referralLeads.createdAt));
  return rows.map((r) => ({ ...r.l, referrerName: r.b }));
}

export async function setLeadStatus(db: Db, id: string, status: string): Promise<void> {
  if (!(STATUSES as readonly string[]).includes(status)) throw new Error('Unknown status');
  await db.update(referralLeads).set({ status: status as LeadStatus }).where(eq(referralLeads.id, id));
}

/** Matt gives the reward by hand for now; only a lead that joined and isn't a self/existing-user one counts. */
export async function markRewardGiven(db: Db, id: string, clock: Clock): Promise<boolean> {
  const rows = await db.update(referralLeads).set({ rewardGivenAt: clock.now() })
    .where(and(eq(referralLeads.id, id), eq(referralLeads.status, 'joined'), eq(referralLeads.selfReferral, false), eq(referralLeads.alreadyUser, false)))
    .returning({ id: referralLeads.id });
  return rows.length > 0;
}
