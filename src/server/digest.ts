import { and, eq, gt, lt, or, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { engineers, enquiries } from '@/db/schema';
import { isDigestDue, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { inboxLink, sendEngineerSms } from './enquiries';
import { render } from './templates';

export function digestSummary(n: number, noHeat: number, installs: number): string {
  const parts = [noHeat && `${noHeat} no heat`, installs && `${installs} install`].filter(Boolean);
  return `${n} new ${n === 1 ? 'enquiry' : 'enquiries'}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

/** Once per workday at digestTime (London), text each engineer a count of new open enquiries. Returns digests sent. */
export async function runDigest(db: Db, p: Providers, clock: Clock): Promise<number> {
  const now = clock.now();
  let sent = 0;
  for (const eng of await db.select().from(engineers)) {
    const last = eng.settings.lastDigestAt ? new Date(eng.settings.lastDigestAt) : null;
    if (!isDigestDue(now, last, eng.settings)) continue;
    const fresh = await withTenant(db, eng.id, (tx) =>
      tx
        .select({ jobType: enquiries.jobType })
        .from(enquiries)
        .where(and(eq(enquiries.status, 'open'), lt(enquiries.createdAt, now), last ? gt(enquiries.createdAt, last) : undefined)),
    );
    if (fresh.length > 0) {
      const summary = digestSummary(fresh.length, fresh.filter((e) => e.jobType === 'no_heat').length, fresh.filter((e) => e.jobType === 'install').length);
      await sendEngineerSms(db, p, eng, 'digest', render(eng, 'digest', { summary, link: inboxLink() }));
      sent++;
    }
    await db.update(engineers).set({ settings: { ...eng.settings, lastDigestAt: now.toISOString() } }).where(eq(engineers.id, eng.id));
  }
  return sent;
}

/** Delete voicemail recordings and photos older than each engineer's retention period. Returns files deleted. */
export async function runRetention(db: Db, p: Providers, clock: Clock): Promise<number> {
  const now = clock.now();
  let deleted = 0;
  for (const eng of await db.select().from(engineers)) {
    const cutoff = new Date(now.getTime() - eng.settings.retentionDays * 24 * 60 * 60 * 1000);
    const old = await withTenant(db, eng.id, (tx) =>
      tx
        .select()
        .from(enquiries)
        .where(and(lt(enquiries.createdAt, cutoff), or(sql`${enquiries.recordingKey} IS NOT NULL`, sql`cardinality(${enquiries.photoKeys}) > 0`))),
    );
    for (const e of old) {
      for (const key of [...(e.recordingKey ? [e.recordingKey] : []), ...e.photoKeys]) {
        await p.files.delete(key);
        deleted++;
      }
      await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({ recordingKey: null, photoKeys: [] }).where(eq(enquiries.id, e.id)));
    }
  }
  return deleted;
}
