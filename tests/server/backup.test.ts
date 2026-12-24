import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { getDb, withTenant, type Db } from '@/db/client';
import { diskFileStore } from '@/providers/fake/files';
import { KEEP_BACKUPS, goodBackups, makeBackup, prune } from '@/server/backup';
import { restoreBackupFile, verifyBackupFile } from '@/server/backup-file';
import { GET } from '@/app/api/admin/backup/route';
import { pullBackup } from '../../scripts/backup-pull';
import { insertEngineer } from '../helpers';

const PASS = 'correct horse battery staple';
const PHOTO = new Uint8Array(Array.from({ length: 200_000 }, (_, i) => (i * 31) % 256));
let root: string; let db: Db; let a: schema.Engineer; let b: schema.Engineer; let key: string;
const saved = { dir: process.env.DATA_DIR, pass: process.env.BACKUP_PASSPHRASE };
const disk = () => path.join(root, 'disk');
const basic = (p: string) => ({ authorization: `Basic ${Buffer.from(`matt:${p}`).toString('base64')}` });
const viaRoute = (url: string, init: RequestInit) => GET(new Request(url, { headers: init.headers }));
const pull = (out = path.join(root, 'mac'), password = 'admin') => pullBackup({ url: 'https://live.example', password, out, fetch: viaRoute });

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'pm-backup-'));
  process.env.DATA_DIR = disk();
  process.env.BACKUP_PASSPHRASE = PASS;
  db = await getDb();
  a = await insertEngineer(db, { businessName: 'Ash Heating' });
  b = await insertEngineer(db, { businessName: 'Birch Gas' });
  for (const e of [a, b]) {
    await withTenant(db, e.id, (tx) => tx.insert(schema.enquiries).values({ engineerId: e.id, source: 'call', urgency: 2, phoneKind: 'mobile', customerPhone: '+447700900123', installToken: `t-${e.slug}` }));
  }
  key = `${a.id}/route/x/photo.jpg`;
  await diskFileStore(path.join(disk(), 'files')).put(key, PHOTO, 'image/jpeg');
}, 60_000);
beforeEach(() => { process.env.BACKUP_PASSPHRASE = PASS; });
afterAll(async () => {
  await (db as unknown as { $client: PGlite }).$client.close();
  process.env.DATA_DIR = saved.dir;
  if (saved.pass === undefined) delete process.env.BACKUP_PASSPHRASE; else process.env.BACKUP_PASSPHRASE = saved.pass;
  rmSync(root, { recursive: true, force: true });
});

describe('the whole round trip', () => {
  it('backs up, pulls, restores and opens with the same rows, file and tenant walls', async () => {
    // The app carries on writing while the backup is made; every write must still land.
    const busy = Promise.all(Array.from({ length: 20 }, (_, i) => withTenant(db, a.id, (tx) => tx.insert(schema.customers).values({ engineerId: a.id, name: `Busy ${i}` }))));
    const made = await makeBackup(db);
    await busy;
    expect(await db.select().from(schema.customers)).toHaveLength(20);

    const got = await pull();
    expect(readFileSync(got.file).equals(readFileSync(made.path))).toBe(true);
    // Nothing readable in the file.
    for (const secret of ['Ash Heating', '447700900123', 'photo.jpg']) expect(readFileSync(got.file).includes(secret)).toBe(false);

    const into = path.join(root, 'restored');
    const cli = spawnSync('npx', ['tsx', 'scripts/backup-restore.ts', '--file', got.file, '--into', into], { env: { ...process.env, BACKUP_PASSPHRASE: PASS }, encoding: 'utf8' });
    expect(cli.stderr).toBe('');
    expect(cli.stdout).toContain('Restored');

    const pg = new PGlite(path.join(into, 'pg'));
    const back = drizzle(pg, { schema });
    try {
      const all = (d: Db, t: 'engineers' | 'enquiries' | '_migrations') => d.execute(sql.raw(`SELECT * FROM ${t} ORDER BY 1`)).then((r) => r.rows);
      for (const t of ['engineers', 'enquiries', '_migrations'] as const) expect(await all(back, t)).toEqual(await all(db, t));
      const photo = await diskFileStore(path.join(into, 'files')).get(key);
      expect(photo?.contentType).toBe('image/jpeg');
      expect(Buffer.from(photo!.data).equals(Buffer.from(PHOTO))).toBe(true);

      // Row-level security came back too: each engineer sees only their own, and can't write another's.
      for (const e of [a, b]) {
        const rows = await withTenant(back, e.id, (tx) => tx.select().from(schema.enquiries));
        expect(rows.map((r) => r.engineerId)).toEqual([e.id]);
      }
      await expect(withTenant(back, a.id, (tx) => tx.insert(schema.customers).values({ engineerId: b.id, name: 'Not mine' }))).rejects.toThrow();
      const force = await pg.query<{ n: number }>("SELECT count(*)::int n FROM pg_class WHERE relrowsecurity AND relforcerowsecurity");
      const live = await db.execute(sql`SELECT count(*)::int n FROM pg_class WHERE relrowsecurity AND relforcerowsecurity`);
      expect(force.rows[0].n).toBeGreaterThan(5);
      expect(force.rows).toEqual(live.rows);
    } finally { await pg.close(); }
  }, 60_000);

  it('leaves no unlocked copy of the database behind', async () => {
    await makeBackup(db);
    expect(readdirSync(path.join(disk(), 'backups')).every((n) => /\.pmbackup(\.json)?$/.test(n))).toBe(true);
  });
});

describe('a backup that can’t be trusted', () => {
  const bad = async (change: (file: string) => void, pass = PASS) => {
    const { file } = await pull(path.join(root, `bad-${Math.random()}`));
    change(file);
    const into = path.join(root, `into-${Math.random()}`);
    const err = await restoreBackupFile(file, into, pass).then(() => null, (e: Error) => e);
    expect(existsSync(into)).toBe(false);
    expect(readdirSync(root).some((n) => n.includes('.unpacking-'))).toBe(false);
    return err?.message;
  };
  const flip = (at: (n: number) => number) => (f: string) => { const d = readFileSync(f); d[at(d.length)] ^= 1; writeFileSync(f, d); };

  it('wrong passphrase', async () => expect(await bad(() => {}, 'a different passphrase')).toMatch(/Wrong passphrase/));
  it('one bit changed in the middle, or in the seal', async () => {
    expect(await bad(flip((n) => n >> 1))).toMatch(/damaged/);
    expect(await bad(flip((n) => n - 1))).toMatch(/damaged/);
  });
  it('cut short', async () => {
    expect(await bad((f) => truncateSync(f, readFileSync(f).length - 1000))).toMatch(/damaged/);
    expect(await bad((f) => truncateSync(f, 40))).toMatch(/damaged/);
  });
  it('not a backup at all', async () => expect(await bad((f) => writeFileSync(f, 'x'.repeat(500)))).toMatch(/isn’t a Plumbers Mate backup/));

  it('is refused by the pull when the checksum doesn’t match, keeping nothing', async () => {
    const out = path.join(root, 'mac-damaged');
    const damaged = async (url: string, init: RequestInit) => { const r = await viaRoute(url, init); const d = Buffer.from(await r.arrayBuffer()); d[100] ^= 1; return new Response(d, { headers: r.headers }); };
    await expect(pullBackup({ url: 'https://live.example', password: 'admin', out, fetch: damaged })).rejects.toThrow(/checksum/);
    expect(readdirSync(out)).toEqual([]);
  });
});

describe('restoring', () => {
  it('never writes into a folder with anything in it', async () => {
    const { file } = await pull();
    const into = path.join(root, 'in-use');
    mkdirSync(into, { recursive: true });
    writeFileSync(path.join(into, 'keep.txt'), 'mine');
    await expect(restoreBackupFile(file, into, PASS)).rejects.toThrow(/already has something/);
    expect(readdirSync(into)).toEqual(['keep.txt']);
  });
  it('is fine with an empty folder', async () => {
    const { file } = await pull();
    const into = path.join(root, 'empty');
    mkdirSync(into);
    await restoreBackupFile(file, into, PASS);
    expect(existsSync(path.join(into, 'pg', 'PG_VERSION'))).toBe(true);
  });
});

describe('restoring the live copy as it starts', () => {
  const start = (data: string, pass = PASS) => spawnSync('sh', ['scripts/start-live.sh'], { env: { ...process.env, DATA_DIR: data, BACKUP_PASSPHRASE: pass, LIVE_START_CHECK_ONLY: '1' }, encoding: 'utf8' });
  const live = async (name: string) => {
    const data = path.join(root, name);
    mkdirSync(path.join(data, 'pg'), { recursive: true });
    writeFileSync(path.join(data, 'pg', 'PG_VERSION'), 'before');
    const { file } = await pull();
    writeFileSync(path.join(data, 'restore-this.pmbackup'), readFileSync(file));
    return data;
  };
  it('unpacks restore-this.pmbackup, swaps it in once, and keeps the old data', async () => {
    const data = await live('live-ok');
    expect(start(data).status).toBe(0);
    expect(readFileSync(path.join(data, 'pg', 'PG_VERSION'), 'utf8')).toMatch(/^\d+/);
    expect(existsSync(path.join(data, 'files', key))).toBe(true);
    const names = readdirSync(data).sort();
    expect(names).toEqual([expect.stringMatching(/^before-restore-/), 'files', 'pg']);
    expect(start(data).status).toBe(0);
    expect(readdirSync(data).sort()).toEqual(names);
  });
  it('starts with the data it had when the backup won’t open', async () => {
    const data = await live('live-bad');
    expect(start(data, 'the wrong passphrase').status).toBe(0);
    expect(readFileSync(path.join(data, 'pg', 'PG_VERSION'), 'utf8')).toBe('before');
    expect(readdirSync(data).sort()).toEqual(['pg', 'restore-failed.pmbackup']);
  });
});

describe('the download address', () => {
  const get = (headers: Record<string, string> = {}) => GET(new Request('https://live.example/api/admin/backup', { headers }));
  it('needs the admin password', async () => {
    expect((await get()).status).toBe(401);
    expect((await get(basic('wrong'))).status).toBe(401);
  });
  it('is never cached', async () => {
    const r = await get(basic('admin'));
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    await r.body?.cancel();
  });
  it('refuses, rather than sending anything unlocked, without a proper passphrase', async () => {
    for (const p of ['', 'short']) {
      process.env.BACKUP_PASSPHRASE = p;
      const r = await get(basic('admin'));
      expect(r.status).toBe(503);
      expect(await r.json()).toEqual({ error: expect.stringContaining('BACKUP_PASSPHRASE') });
      await expect(makeBackup(db)).rejects.toThrow(/not set up/);
    }
  });
  it('the pull won’t send the password over plain http', async () => {
    await expect(pullBackup({ url: 'http://live.example', password: 'x', out: root })).rejects.toThrow(/https/);
  });
});

describe('keeping backups', () => {
  const dir = () => path.join(disk(), 'backups');
  const fake = (iso: string, size = 10, claimed = size) => {
    const f = path.join(dir(), `plumbers-mate-${iso.replace(/[-:]/g, '')}.pmbackup`);
    writeFileSync(f, 'x'.repeat(size));
    writeFileSync(`${f}.json`, JSON.stringify({ createdAt: iso, size: claimed, sha256: 'f'.repeat(64) }));
  };
  beforeEach(() => { rmSync(dir(), { recursive: true, force: true }); mkdirSync(dir(), { recursive: true }); });

  it('keeps the newest of each day for a week', async () => {
    for (let d = 1; d <= 10; d++) for (const h of ['09', '15']) fake(`2026-12-${String(d).padStart(2, '0')}T${h}:00:00Z`);
    await prune();
    const kept = (await goodBackups()).map((x) => x.createdAt);
    expect(kept).toHaveLength(KEEP_BACKUPS);
    expect(kept[0]).toBe('2026-12-10T15:00:00Z');
    expect(kept.at(-1)).toBe('2026-12-04T15:00:00Z');
  });
  it('doesn’t count a half-written file, and clears it away next time', async () => {
    fake('2026-12-01T09:00:00Z', 10, 99);
    writeFileSync(path.join(dir(), 'plumbers-mate-20261202T090000Z.pmbackup'), 'no note');
    writeFileSync(path.join(dir(), 'plumbers-mate-20261203T090000Z.pmbackup.part'), 'half');
    expect(await goodBackups()).toEqual([]);
    const made = await makeBackup(db);
    expect(readdirSync(dir()).sort()).toEqual([made.name, `${made.name}.json`]);
    await verifyBackupFile(made.path, PASS);
  });
});
