import { and, count, eq, lt } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { engineers, optOuts, processedEvents, smsLog, type Engineer } from '@/db/schema';
import { isUkMobile, normalisePhone } from '@/domain/phone';
import { londonDate } from '@/domain/time';
import { safeError } from '@/lib/safe-error';
import type { Messenger } from '../types';

/** Most texts in a day (London), so a bug or a prank can't run up a bill. */
export const DAILY_TEXTS = 60; // everything ordinary, per engineer
export const DAILY_TEXTS_PER_CALLER = 3;
export const DAILY_LOGIN_CODES = 10; // on top of 3 every 15 minutes (server/auth.ts)
export const DAILY_GAS_ALERTS = 20;
const KEEP_DAYS = 7;

type Lane = 'normal' | 'login' | 'urgent';
type Limit = 'engineer' | 'caller' | 'login' | 'urgent';

/** The text was held back on purpose. The message is fit to show the engineer and never has a number in it. */
export class TextHeldBack extends Error {
  constructor(message: string) { super(message); this.name = 'TextHeldBack'; }
}

const HELD: Record<Limit, string> = {
  engineer: `That’s ${DAILY_TEXTS} texts today, the daily limit. Texts start again tomorrow.`,
  caller: `They’ve had ${DAILY_TEXTS_PER_CALLER} texts from you today, the daily limit. Ring them instead.`,
  login: 'Too many log-in codes today. Try again tomorrow.',
  urgent: 'Too many gas alerts today. Check the inbox.',
};
const TELL: Record<Limit, string> = {
  engineer: `its limit of ${DAILY_TEXTS} texts today. No more go out until midnight, except log-in codes and gas alerts.`,
  caller: `the limit of ${DAILY_TEXTS_PER_CALLER} texts to one caller today. That caller gets no more until midnight.`,
  login: `its limit of ${DAILY_LOGIN_CODES} log-in codes today. They can’t log in afresh until midnight.`,
  urgent: `its limit of ${DAILY_GAS_ALERTS} gas alerts today. Check the inbox.`,
};

export interface GuardOptions {
  /** Matt's mobile (OWNER_ALERT_NUMBER) and the number his alerts come from (TWILIO_NUMBER). */
  alertTo: string;
  alertFrom: string;
  now?: () => Date;
}

/**
 * Wraps the real messenger, so every text from anywhere in the app passes through here: UK mobiles only, STOP respected,
 * and the daily limits. The place is taken in the database before the text goes, so two at once can't both slip through.
 */
export function guardedMessenger(db: Db, inner: Messenger, o: GuardOptions): Messenger {
  const now = o.now ?? (() => new Date());

  /** Tell Matt the first time each limit is hit for each engineer each day. Never lets a problem here hide the real one. */
  async function tellMatt(eng: Engineer | undefined, limit: Limit, day: string) {
    const key = `text-limit:${day}:${eng?.id ?? 'platform'}:${limit}`;
    const who = eng?.businessName ?? 'Plumbers Mate';
    console.warn(`Daily text limit reached (${limit})`);
    try {
      const first = await db.insert(processedEvents).values({ sid: key }).onConflictDoNothing().returning();
      if (!first.length) return;
      try {
        await inner.send({ from: o.alertFrom, to: o.alertTo, body: `Plumbers Mate: ${who} has hit ${TELL[limit]}` });
      } catch (e) {
        await db.delete(processedEvents).where(eq(processedEvents.sid, key));
        throw e;
      }
    } catch (e) {
      console.error('Couldn’t tell Matt about a text limit:', safeError(e));
    }
  }

  return {
    async send(msg) {
      const to = normalisePhone(msg.to);
      if (!to || !isUkMobile(to)) throw new TextHeldBack('That isn’t a UK mobile number.');
      const [eng] = await db.select().from(engineers).where(eq(engineers.businessNumber, msg.from));
      const toHim = !!eng && normalisePhone(eng.mobileNumber) === to;
      // Only texts to the engineer's own mobile can use the login and gas lanes.
      const lane: Lane = toHim && msg.kind === 'login_code' ? 'login' : toHim && msg.kind === 'gas_alert' ? 'urgent' : 'normal';
      const day = londonDate(now());

      const place = await db.transaction(async (tx): Promise<{ id: string } | { limit: Limit } | 'stopped'> => {
        if (eng && !toHim) {
          const [out] = await tx.select().from(optOuts).where(and(eq(optOuts.engineerId, eng.id), eq(optOuts.phone, to)));
          if (out) return 'stopped';
        }
        // Texts from Matt's own number (no engineer) are counted together under the sending number.
        const sender = eng?.id ?? 'platform';
        const used = async (...more: Parameters<typeof and>) =>
          (await tx.select({ n: count() }).from(smsLog).where(and(eq(smsLog.sender, sender), eq(smsLog.day, day), eq(smsLog.lane, lane), ...more)))[0].n;
        const most = lane === 'login' ? DAILY_LOGIN_CODES : lane === 'urgent' ? DAILY_GAS_ALERTS : DAILY_TEXTS;
        if ((await used()) >= most) return { limit: lane === 'normal' ? 'engineer' : lane };
        if (!toHim && (await used(eq(smsLog.toPhone, to))) >= DAILY_TEXTS_PER_CALLER) return { limit: 'caller' };
        await tx.delete(smsLog).where(lt(smsLog.day, londonDate(new Date(now().getTime() - KEEP_DAYS * 86_400_000))));
        const [row] = await tx.insert(smsLog).values({ sender, day, lane, toPhone: to }).returning({ id: smsLog.id });
        return row;
      });

      if (place === 'stopped') throw new TextHeldBack('They’ve asked not to get texts.');
      if ('limit' in place) {
        await tellMatt(eng, place.limit, day);
        throw new TextHeldBack(HELD[place.limit]);
      }
      try {
        return await inner.send({ ...msg, to });
      } catch (e) {
        // It definitely didn't go, so it doesn't count.
        await db.delete(smsLog).where(eq(smsLog.id, place.id));
        throw e;
      }
    },
  };
}
