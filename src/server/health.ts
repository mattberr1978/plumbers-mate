import { asc, sql } from 'drizzle-orm';
import { config } from '@/config';
import type { Db } from '@/db/client';
import { engineers } from '@/db/schema';
import { normalisePhone } from '@/domain/phone';
import { londonDate, londonParts } from '@/domain/time';
import { isAdminAuthorized } from '@/lib/admin-auth';
import type { Providers } from '@/providers';
import { backupPassphrase, freeBytes, goodBackups } from './backup';
import { opsState, updateOps, type ErrorCount } from './ops';

const MB = 1024 * 1024;
const HOUR = 60 * 60 * 1000;
export const BACKUP_LATE_HOURS = 36;
export const DISK_LOW_BYTES = 200 * MB;
/** One job from each Render cron job, and how long its silence can be normal (the 15-minute ones stop overnight). */
export const TIMERS = [
  { job: 'digest', name: 'The 15-minute timers', hours: 12 },
  { job: 'retention', name: 'The daily timer', hours: 36 },
] as const;

/** Read-only check for uptime monitors and Render: the app runs and the database answers. Nothing else may ever fail it. */
export async function checkHealth(db: Db): Promise<{ ok: boolean }> {
  try {
    await db.execute(sql`SELECT 1`);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export interface HealthDetail {
  ok: boolean;
  database: 'ok' | 'not answering';
  /** Plain words, ready to text to Matt. Empty = nothing to do. */
  problems: string[];
  disk: { freeMB: number | null };
  backup: { setUp: boolean; last: string | null; ageHours: number | null; kept: number };
  timers: Record<string, string>;
  errors: ErrorCount[];
}

const ago = (hours: number) => (hours >= 48 ? `${Math.floor(hours / 24)} days` : `${Math.floor(hours)} hours`);

export async function healthDetail(db: Db, now = new Date()): Promise<HealthDetail> {
  const { ok } = await checkHealth(db);
  const ops = opsState();
  const hoursSince = (iso: string) => (now.getTime() - Date.parse(iso)) / HOUR;
  const problems: string[] = [];

  const backups = await goodBackups();
  const last = backups[0]?.createdAt ?? null;
  const late = hoursSince(last ?? ops.since);
  if (late > BACKUP_LATE_HOURS) problems.push(last ? `Last good backup was ${ago(late)} ago.` : backupPassphrase() ? 'No backup has been made yet.' : 'Backups are not set up.');

  const free = await freeBytes().catch(() => null);
  if (free !== null && free < DISK_LOW_BYTES) problems.push(`Disk nearly full: ${Math.floor(free / MB)}MB left.`);

  for (const t of TIMERS) {
    const silent = hoursSince(ops.timers[t.job] ?? ops.since);
    if (silent > t.hours) problems.push(ops.timers[t.job] ? `${t.name} stopped ${ago(silent)} ago.` : `${t.name} never started.`);
  }
  if (!ok) problems.unshift('The database is not answering.');

  return {
    ok, database: ok ? 'ok' : 'not answering', problems,
    disk: { freeMB: free === null ? null : Math.floor(free / MB) },
    backup: { setUp: !!backupPassphrase(), last, ageHours: last ? Math.round(late * 10) / 10 : null, kept: backups.length },
    timers: ops.timers,
    errors: ops.errors,
  };
}

/** GET /api/health/detail – the full picture for Matt, admin password needed. Always 200: it reports, it never restarts anything. */
export async function healthDetailRequest(db: Db, req: Request): Promise<Response> {
  const headers = { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' };
  if (!isAdminAuthorized(req.headers.get('authorization'), config().ADMIN_PASSWORD)) {
    return new Response('{"error":"Admin password needed"}', { status: 401, headers: { ...headers, 'WWW-Authenticate': 'Basic realm="Plumbers Mate admin"' } });
  }
  return new Response(JSON.stringify(await healthDetail(db), null, 2), { headers });
}

/**
 * Text Matt when something needs a look: one text listing everything, at most one a day, between 8am and 9pm.
 * Does nothing without OWNER_ALERT_NUMBER. Returns whether it sent.
 */
export async function runAlerts(db: Db, p: Pick<Providers, 'messenger'>, now = new Date()): Promise<boolean> {
  const to = normalisePhone(config().OWNER_ALERT_NUMBER ?? '');
  const today = londonDate(now);
  const { minutes } = londonParts(now);
  if (!to || minutes < 8 * 60 || minutes >= 21 * 60 || opsState().lastAlertDay === today) return false;
  const { problems } = await healthDetail(db, now);
  if (!problems.length || opsState().lastAlertDay === today) return false;
  // Noted before sending, so two checks at once (or a full disk) can't text twice.
  const before = opsState().lastAlertDay;
  await updateOps((s) => { s.lastAlertDay = today; });
  try {
    // Texts have to come from a number we own: the first engineer's business number.
    const [eng] = await db.select({ from: engineers.businessNumber }).from(engineers).orderBy(asc(engineers.createdAt)).limit(1);
    if (!eng) throw new Error('no number to text from');
    await p.messenger.send({ from: eng.from, to, body: `Plumbers Mate needs a look. ${problems.join(' ')} See Backups and alerts in the runbook.` });
    return true;
  } catch {
    console.error('Alert text not sent');
    await updateOps((s) => { s.lastAlertDay = before; });
    return false;
  }
}

const g = globalThis as unknown as { __pmLastAlertCheck?: number };
/**
 * Timers can't report that timers have stopped. Render taps /api/health all day, so that sets this off in the
 * background, every 15 minutes at most. It never slows or fails the health answer.
 */
export function checkAlertsSoon(run: () => Promise<unknown>, now = Date.now()): void {
  if (!config().OWNER_ALERT_NUMBER || now - (g.__pmLastAlertCheck ?? 0) < 15 * 60 * 1000) return;
  // The first tap after a start only starts the clock: the timers may be about to catch up.
  const first = g.__pmLastAlertCheck === undefined;
  g.__pmLastAlertCheck = now;
  if (!first) void run().catch(() => console.error('Alert check failed'));
}
