import { and, eq, gt, lt, ne, or, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { engineers, enquiries, routeDays, routeStops } from '@/db/schema';
import { ADDRESS_REMOVED, routeStopCutoff } from '@/domain/retention';
import { isDigestDue, type Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { inboxLink, sendEngineerSms } from './enquiries';
import { render } from './templates';
import { mergeSettings } from './settings';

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
    await mergeSettings(db, eng.id, { lastDigestAt: now.toISOString() });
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

/**
 * Route day lists are addresses in tenants' homes. ROUTE_STOP_RETENTION_DAYS after the list's day each stop loses its
 * address, postcode, note and photos; job number, status, reason, time and pay stay for the pay records.
 * Works whether or not the feature is switched on. Returns stops cleared.
 */
export async function runRouteRetention(db: Db, p: Pick<Providers, 'files'>, clock: Clock): Promise<number> {
  const cutoff = routeStopCutoff(clock.now());
  let cleared = 0;
  for (const eng of await db.select({ id: engineers.id }).from(engineers)) {
    const old = await withTenant(db, eng.id, (tx) =>
      tx.select({ id: routeStops.id, photoKeys: routeStops.photoKeys }).from(routeStops)
        .innerJoin(routeDays, eq(routeStops.dayId, routeDays.id))
        .where(and(lt(routeDays.day, cutoff), or(ne(routeStops.address, ADDRESS_REMOVED), sql`${routeStops.postcode} IS NOT NULL`, sql`${routeStops.note} IS NOT NULL`, sql`cardinality(${routeStops.photoKeys}) > 0`))),
    );
    for (const s of old) {
      for (const key of s.photoKeys) await p.files.delete(key);
      await withTenant(db, eng.id, (tx) => tx.update(routeStops).set({ address: ADDRESS_REMOVED, postcode: null, note: null, photoKeys: [] }).where(eq(routeStops.id, s.id)));
      cleared++;
    }
  }
  return cleared;
}
