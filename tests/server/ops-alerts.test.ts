import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createTestDb, type Db } from '@/db/client';
import type { SmsMessage } from '@/providers/types';
import { checkAlertsSoon, healthDetail, healthDetailRequest, runAlerts } from '@/server/health';
import { opsState, recordError, timerRan, updateOps } from '@/server/ops';
import { insertEngineer } from '../helpers';

let root: string; let db: Db; let n = 0; let sent: SmsMessage[];
const messenger = { send: async (m: SmsMessage) => { sent.push(m); return { sid: 'x' }; } };
const saved = process.env.DATA_DIR;
const NOW = new Date('2026-12-10T12:00:00Z');
const hoursAgo = (h: number, from = NOW) => new Date(from.getTime() - h * 3_600_000);
const backupAt = (d: Date) => {
  const dir = path.join(process.env.DATA_DIR!, 'backups');
  mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `plumbers-mate-${d.toISOString().replace(/[-:]|\.\d+/g, '')}.pmbackup`);
  writeFileSync(f, 'x');
  writeFileSync(`${f}.json`, JSON.stringify({ createdAt: d.toISOString(), size: 1, sha256: '0' }));
};
const allWell = async () => { backupAt(hoursAgo(3)); await timerRan('digest', hoursAgo(0.2)); await timerRan('retention', hoursAgo(3)); };

beforeAll(() => { root = mkdtempSync(path.join(tmpdir(), 'pm-ops-')); });
beforeEach(async () => {
  process.env.DATA_DIR = path.join(root, String(n++));
  mkdirSync(process.env.DATA_DIR, { recursive: true });
  process.env.OWNER_ALERT_NUMBER = '07700 900999';
  db = await createTestDb();
  await insertEngineer(db, { businessNumber: '+447700900100' });
  sent = [];
  await updateOps((s) => { s.since = hoursAgo(1000).toISOString(); });
});
afterAll(() => { process.env.DATA_DIR = saved; delete process.env.OWNER_ALERT_NUMBER; rmSync(root, { recursive: true, force: true }); });

describe('alerts to Matt', () => {
  it('says nothing when all is well', async () => {
    await allWell();
    expect((await healthDetail(db, NOW)).problems).toEqual([]);
    expect(await runAlerts(db, { messenger }, NOW)).toBe(false);
    expect(sent).toEqual([]);
  });
  it('one text for everything wrong, once a day, from a number we own', async () => {
    backupAt(hoursAgo(50));
    await timerRan('digest', hoursAgo(20));
    await timerRan('retention', hoursAgo(50));
    const all = await Promise.all([runAlerts(db, { messenger }, NOW), runAlerts(db, { messenger }, NOW)]);
    expect(all.filter(Boolean)).toHaveLength(1);
    expect(sent).toEqual([{ from: '+447700900100', to: '+447700900999', body: 'Plumbers Mate needs a look. Last good backup was 2 days ago. The 15-minute timers stopped 20 hours ago. The daily timer stopped 2 days ago. See Backups and alerts in the runbook.' }]);
    expect(await runAlerts(db, { messenger }, new Date('2026-12-10T19:00:00Z'))).toBe(false);
    expect(await runAlerts(db, { messenger }, new Date('2026-12-11T12:00:00Z'))).toBe(true);
  });
  it('35 hours is fine, 37 is not', async () => {
    await allWell();
    rmSync(path.join(process.env.DATA_DIR!, 'backups'), { recursive: true });
    backupAt(hoursAgo(37));
    expect((await healthDetail(db, NOW)).problems).toEqual(['Last good backup was 37 hours ago.']);
    backupAt(hoursAgo(35));
    expect((await healthDetail(db, NOW)).problems).toEqual([]);
  });
  it('the timers’ normal night off is not a fault', async () => {
    const eight = new Date('2026-07-10T07:00:00Z'); // 8am in summer
    backupAt(hoursAgo(20, eight));
    await timerRan('digest', new Date('2026-07-09T21:45:00Z'));
    await timerRan('retention', new Date('2026-07-09T09:00:00Z'));
    expect((await healthDetail(db, eight)).problems).toEqual([]);
  });
  it('a brand new copy gets time to make its first backup', async () => {
    await updateOps((s) => { s.since = hoursAgo(5).toISOString(); });
    expect((await healthDetail(db, NOW)).problems).toEqual([]);
  });
  it('waits for the morning, and needs a number', async () => {
    expect(await runAlerts(db, { messenger }, new Date('2026-12-10T03:00:00Z'))).toBe(false);
    delete process.env.OWNER_ALERT_NUMBER;
    expect(await runAlerts(db, { messenger }, NOW)).toBe(false);
    expect(sent).toEqual([]);
  });
  it('tries again later if the text didn’t go', async () => {
    expect(await runAlerts(db, { messenger: { send: async () => { throw new Error('down'); } } }, NOW)).toBe(false);
    expect(await runAlerts(db, { messenger }, NOW)).toBe(true);
  });
  it('health taps set it off every 15 minutes at most', async () => {
    let runs = 0;
    const run = async () => { runs++; };
    const t = Date.now();
    for (const m of [0, 1, 16, 17, 32]) checkAlertsSoon(run, t + m * 60_000);
    expect(runs).toBe(2);
  });
});

describe('the detail page', () => {
  it('needs the admin password, and is 200 even with problems, so nothing restarts the app over it', async () => {
    expect((await healthDetailRequest(db, new Request('http://x/api/health/detail'))).status).toBe(401);
    const r = await healthDetailRequest(db, new Request('http://x/api/health/detail', { headers: { authorization: `Basic ${btoa('m:admin')}` } }));
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.database).toBe('ok');
    expect(d.problems.length).toBeGreaterThan(0);
    expect(d.disk.freeMB).toBeGreaterThan(0);
  });
});

describe('error counts', () => {
  it('counts repeats and never keeps the message', async () => {
    const e = Object.assign(new Error('Failed query for Mrs Jones 07700900123 at 8 Ash Close'), { name: 'DrizzleQueryError', cause: { code: '23505' } });
    await recordError(e, '/inbox/[id] (render)');
    await recordError(e, '/inbox/[id] (render)');
    await recordError({ name: 'Mrs Jones', code: '8 Ash Close' }, '/x');
    expect(opsState().errors.map((x) => [x.kind, x.where, x.count]).sort()).toEqual([['DrizzleQueryError 23505', '/inbox/[id] (render)', 2], ['Error', '/x', 1]]);
    expect(readFileSync(path.join(process.env.DATA_DIR!, 'ops/status.json'), 'utf8')).not.toMatch(/Jones|07700|Ash/);
  });
  it('keeps at most 50 kinds', async () => {
    for (let i = 0; i < 60; i++) await recordError(new Error('x'), `/p${i}`, new Date(NOW.getTime() + i * 1000));
    expect(opsState().errors).toHaveLength(50);
    expect(opsState().errors[0].where).toBe('/p59');
  });
});
