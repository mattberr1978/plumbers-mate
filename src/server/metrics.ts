import { and, eq, gte, inArray, lt, notLike } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { callLogs, enquiries, messages } from '@/db/schema';
import { travelBand } from '@/domain/travel';
import { ENQUIRY_SOURCES, type EnquirySource } from '@/domain/types';
import { findEngineerById } from './enquiries';

export interface PilotMetrics {
  bySource: Record<EnquirySource, number>;
  byJobType: Record<string, number>;
  byHeardAbout: Record<string, number>;
  callsLive: number;
  callsCaptured: number;
  medianMinutesToCallback: number | null;
  won: number;
  installs: number;
  declinedOutsideArea: number;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export async function weeklyMetrics(db: Db, engId: string, from: Date, to: Date): Promise<PilotMetrics> {
  const eng = await findEngineerById(db, engId);
  if (!eng) throw new Error('Engineer not found');
  const [rows, calls] = await withTenant(db, engId, async (tx) => [
    await tx.select().from(enquiries).where(and(gte(enquiries.createdAt, from), lt(enquiries.createdAt, to))),
    await tx.select().from(callLogs).where(and(gte(callLogs.createdAt, from), lt(callLogs.createdAt, to))),
  ] as const);

  const bySource = Object.fromEntries(ENQUIRY_SOURCES.map((s) => [s, 0])) as Record<EnquirySource, number>;
  const byJobType: Record<string, number> = {};
  const byHeardAbout: Record<string, number> = {};
  for (const e of rows) {
    bySource[e.source]++;
    if (e.heardAbout) byHeardAbout[e.heardAbout] = (byHeardAbout[e.heardAbout] ?? 0) + 1;
    const k = e.jobType ?? 'unknown';
    byJobType[k] = (byJobType[k] ?? 0) + 1;
  }
  const inbound = calls.filter((c) => c.kind === 'inbound');
  return {
    bySource,
    byJobType,
    byHeardAbout,
    callsLive: inbound.filter((c) => c.answeredLive).length,
    callsCaptured: inbound.filter((c) => !c.answeredLive && c.enquiryId).length,
    medianMinutesToCallback: median(rows.filter((e) => e.callbackAt).map((e) => Math.round((e.callbackAt!.getTime() - e.createdAt.getTime()) / 60000))),
    won: rows.filter((e) => e.outcome === 'won').length,
    installs: rows.filter((e) => e.jobType === 'install').length,
    declinedOutsideArea: rows.filter((e) => e.status === 'declined' && ['red', 'outside'].includes(travelBand(e.travelMinutes, eng.settings))).length,
  };
}

export interface MissedCallStats {
  /** Calls the engineer didn't answer. */
  missed: number;
  /** ...that got a text back. */
  textedBack: number;
  /** ...that ended up as an enquiry in the inbox. */
  enquiries: number;
  newBoilers: number;
  /** Average minutes from the call to the engineer ringing back (only enquiries already called back). */
  avgCallbackMinutes: number | null;
}

/** "Calls you'd have missed": real unanswered calls in [from, to). The simulator's calls (CAsim_…) never count. */
export async function missedCallStats(db: Db, engId: string, from: Date, to: Date): Promise<MissedCallStats> {
  return withTenant(db, engId, async (tx) => {
    const calls = await tx
      .select()
      .from(callLogs)
      .where(and(eq(callLogs.kind, 'inbound'), eq(callLogs.answeredLive, false), notLike(callLogs.callSid, 'CAsim%'), gte(callLogs.createdAt, from), lt(callLogs.createdAt, to)));
    const ids = [...new Set(calls.flatMap((c) => (c.enquiryId ? [c.enquiryId] : [])))];
    const rows = ids.length ? await tx.select().from(enquiries).where(inArray(enquiries.id, ids)) : [];
    const texted = ids.length
      ? new Set((await tx.select({ id: messages.enquiryId }).from(messages).where(and(inArray(messages.enquiryId, ids), eq(messages.direction, 'out'), inArray(messages.kind, ['ack', 'missed_call'])))).map((m) => m.id))
      : new Set<string | null>();
    const mins = rows.filter((e) => e.callbackAt).map((e) => (e.callbackAt!.getTime() - e.createdAt.getTime()) / 60000);
    return {
      missed: calls.length,
      textedBack: calls.filter((c) => c.enquiryId && texted.has(c.enquiryId)).length,
      enquiries: calls.filter((c) => c.enquiryId).length,
      newBoilers: calls.filter((c) => rows.find((e) => e.id === c.enquiryId)?.jobType === 'install').length,
      avgCallbackMinutes: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
    };
  });
}

/** One plain sentence of numbers, used in the Monday text. */
export function missedCallSummary(s: MissedCallStats): string {
  const parts = [
    `${s.missed} ${s.missed === 1 ? 'call' : 'calls'} you couldn\u2019t answer`,
    `${s.textedBack} got your text back`,
    `${s.enquiries} became ${s.enquiries === 1 ? 'an enquiry' : 'enquiries'}`,
    `${s.newBoilers} new ${s.newBoilers === 1 ? 'boiler' : 'boilers'}`,
  ];
  return `${parts.join(', ')}.${s.avgCallbackMinutes === null ? '' : ` You called back in ${s.avgCallbackMinutes} min on average.`}`;
}
