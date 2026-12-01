import { and, gte, lt } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { callLogs, enquiries } from '@/db/schema';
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
