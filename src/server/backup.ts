/**
 * Backups (S3, pilot size): once a day, one encrypted file on the disk holding the database and the uploaded files.
 * Matt pulls a copy to his Mac each week (`npm run backup:pull`), because a backup on the same disk isn't enough.
 *
 * How it stays consistent: only this app may open the database, so we take PGlite's own turn (no query can run), copy
 * the database folder, and let go. That takes a fraction of a second. Squashing and locking the copy happens after,
 * with the app running as normal.
 */
import { createReadStream } from 'node:fs';
import { cp, mkdir, open, readFile, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { PGlite } from '@electric-sql/pglite';
import { config, dataPath } from '@/config';
import type { Db } from '@/db/client';
import { londonDate } from '@/domain/time';
import { isAdminAuthorized } from '@/lib/admin-auth';
import { BackupError, MIN_PASSPHRASE, verifyBackupFile, writeBackupFile } from './backup-file';

const MB = 1024 * 1024;
/** One a day for a week, fewer when they're big – the disk is only 1GB. The newest is always kept. */
export const KEEP_BACKUPS = 7;
export const MAX_BACKUPS_BYTES = 300 * MB;
/** Always left free, so a backup can never fill the disk the live database is on. */
export const SPARE_BYTES = 100 * MB;

const NAME = /^plumbers-mate-\d{8}T\d{6}Z\.pmbackup$/;
export interface GoodBackup { name: string; path: string; createdAt: string; size: number; sha256: string }

const backupsDir = () => dataPath('backups');

/** The passphrase, or null when backups aren't set up (missing or too short to be safe). */
export function backupPassphrase(): string | null {
  const p = config().BACKUP_PASSPHRASE ?? '';
  return p.length >= MIN_PASSPHRASE ? p : null;
}

export async function freeBytes(): Promise<number> {
  const s = await statfs(dataPath('.'));
  return s.bavail * s.bsize;
}

async function folderBytes(dir: string): Promise<number> {
  let total = 0;
  for (const n of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, n.name);
    total += n.isDirectory() ? await folderBytes(p) : await stat(p).then((s) => s.size, () => 0);
  }
  return total;
}

/** Finished, checked backups, newest first. The .json note is written last, so a file without one doesn't count. */
export async function goodBackups(): Promise<GoodBackup[]> {
  const dir = backupsDir();
  const out: GoodBackup[] = [];
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    if (!NAME.test(name)) continue;
    try {
      const file = path.join(dir, name);
      const note = JSON.parse(await readFile(`${file}.json`, 'utf8')) as Pick<GoodBackup, 'createdAt' | 'size' | 'sha256'>;
      if ((await stat(file)).size === note.size) out.push({ ...note, name, path: file });
    } catch { /* unfinished or damaged: not a good backup */ }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const remove = async (b: { path: string }) => { await rm(`${b.path}.json`, { force: true }); await rm(b.path, { force: true }); };

async function syncFolder(dir: string) {
  const fh = await open(dir, 'r');
  try { await fh.sync(); } finally { await fh.close(); }
}

const g = globalThis as unknown as { __pmBackup?: Promise<GoodBackup> | null };

/** Make a backup now. If one is already being made, waits for that one instead. */
export function makeBackup(db: Db): Promise<GoodBackup> {
  g.__pmBackup ??= make(db).finally(() => { g.__pmBackup = null; });
  return g.__pmBackup;
}

async function make(db: Db): Promise<GoodBackup> {
  const passphrase = backupPassphrase();
  if (!passphrase) throw new BackupError(`Backups are not set up: BACKUP_PASSPHRASE needs at least ${MIN_PASSPHRASE} characters`);
  const dir = backupsDir();
  const pgDir = dataPath('pg');
  await mkdir(dir, { recursive: true, mode: 0o700 });

  // Clear anything a crash left half done.
  const good = await goodBackups();
  const keepNames = new Set(good.flatMap((b) => [b.name, `${b.name}.json`]));
  for (const n of await readdir(dir)) if (!keepNames.has(n)) await rm(path.join(dir, n), { recursive: true, force: true });

  // Room for the copy of the database, plus the backup itself as if nothing squashed. Old backups go first, never the newest.
  const pgBytes = await folderBytes(pgDir);
  const need = pgBytes * 2 + (await folderBytes(dataPath('files'))) + (await folderBytes(dataPath('feedback'))) + SPARE_BYTES;
  while ((await freeBytes()) < need && good.length > 1) await remove(good.pop()!);
  if ((await freeBytes()) < need) throw new BackupError(`Not enough room on the disk for a backup (needs ${Math.ceil(need / MB)}MB free)`);

  const createdAt = new Date();
  const name = `plumbers-mate-${createdAt.toISOString().replace(/[-:]|\.\d+/g, '')}.pmbackup`;
  const file = path.join(dir, name);
  const copy = path.join(dir, 'database-copy');
  const part = `${file}.part`;
  try {
    const pg = (db as unknown as { $client: PGlite }).$client;
    await pg.exec('CHECKPOINT');
    // Inside a transaction every other query waits its turn, so the folder can't change under us.
    await pg.transaction(async () => { await cp(pgDir, copy, { recursive: true }); });

    const { sha256, size } = await writeBackupFile(part, [
      { from: copy, as: 'pg', skip: (n) => n === 'postmaster.pid' },
      { from: dataPath('files'), as: 'files' },
      { from: dataPath('feedback'), as: 'feedback' },
    ], passphrase, createdAt);
    // Read it back off the disk before calling it good.
    await verifyBackupFile(part, passphrase);
    await rename(part, file);
    await writeFile(`${file}.json.part`, JSON.stringify({ createdAt: createdAt.toISOString(), size, sha256 }), { mode: 0o600, flush: true });
    await rename(`${file}.json.part`, `${file}.json`);
    await syncFolder(dir);
    await prune();
    return { name, path: file, createdAt: createdAt.toISOString(), size, sha256 };
  } finally {
    await rm(copy, { recursive: true, force: true });
    await rm(part, { force: true });
  }
}

/** Keep the newest of each day, for KEEP_BACKUPS days, within MAX_BACKUPS_BYTES. The newest of all always stays. */
export async function prune(): Promise<void> {
  const days = new Set<string>();
  let total = 0;
  for (const b of await goodBackups()) {
    const day = londonDate(new Date(b.createdAt));
    const first = days.size === 0;
    if (first || (!days.has(day) && days.size < KEEP_BACKUPS && total + b.size <= MAX_BACKUPS_BYTES)) { days.add(day); total += b.size; } else await remove(b);
  }
}

const NO_STORE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

/** GET /api/admin/backup – the newest good backup, still encrypted. Admin password needed. Never makes or serves plain data. */
export async function backupDownload(req: Request): Promise<Response> {
  if (!isAdminAuthorized(req.headers.get('authorization'), config().ADMIN_PASSWORD)) {
    return Response.json({ error: 'Admin password needed' }, { status: 401, headers: { ...NO_STORE, 'WWW-Authenticate': 'Basic realm="Plumbers Mate admin"' } });
  }
  if (!backupPassphrase()) return Response.json({ error: `Backups are not set up: add BACKUP_PASSPHRASE (at least ${MIN_PASSPHRASE} characters) in Render` }, { status: 503, headers: NO_STORE });
  const [latest] = await goodBackups();
  if (!latest) return Response.json({ error: 'There is no backup yet. The first one is made by the daily timer.' }, { status: 404, headers: NO_STORE });
  const stream = createReadStream(latest.path);
  await new Promise<void>((res, rej) => stream.once('open', () => res()).once('error', rej));
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      ...NO_STORE,
      'content-type': 'application/octet-stream',
      'content-length': String(latest.size),
      'content-disposition': `attachment; filename="${latest.name}"`,
      'x-backup-sha256': latest.sha256,
      'x-backup-created': latest.createdAt,
    },
  });
}
