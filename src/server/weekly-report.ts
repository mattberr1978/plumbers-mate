import { engineers } from '@/db/schema';
import type { Db } from '@/db/client';
import { isWeeklyReportDue, lastWeekRange, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { inboxLink, sendEngineerSms } from './enquiries';
import { isFeatureOn } from './features';
import { missedCallStats, missedCallSummary } from './metrics';
import { mergeSettings } from './settings';
import { render } from './templates';

/**
 * Cron job (run hourly): from 8am London on a Monday, text each engineer last week's "calls you'd have missed".
 * Once per Monday. Says nothing when there were no missed calls. Returns texts sent.
 */
export async function runWeeklyReport(db: Db, p: Providers, clock: Clock): Promise<number> {
  const now = clock.now();
  let sent = 0;
  for (const eng of await db.select().from(engineers)) {
    if (!isFeatureOn(eng, 'weeklyReport')) continue;
    const last = eng.settings.lastWeeklyReportAt ? new Date(eng.settings.lastWeeklyReportAt) : null;
    if (!isWeeklyReportDue(now, last)) continue;
    // Claim first so two overlapping cron runs can't both send.
    await mergeSettings(db, eng.id, { lastWeeklyReportAt: now.toISOString() });
    const { from, to } = lastWeekRange(now);
    const stats = await missedCallStats(db, eng.id, from, to);
    if (stats.missed === 0) continue;
    if (await sendEngineerSms(db, p, eng, 'weekly_report', render(eng, 'weeklyReport', { summary: missedCallSummary(stats), link: inboxLink() }))) sent++;
  }
  return sent;
}
