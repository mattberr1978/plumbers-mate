/**
 * The backup file: a compressed, encrypted bundle of folders. No database and no app code in here, so the
 * restore script can use it on a laptop. Everything is streamed; nothing is ever held in memory whole.
 *
 *   header (52 bytes, not secret, but covered by the seal): "PMBACK01" · salt 16 · iv 12 · passphrase check 16
 *   body:   gzip, then AES-256-GCM with a key made from the passphrase (scrypt)
 *   last 16 bytes: the GCM tag – any changed, missing or extra byte makes the whole file fail
 *
 * Inside the gzip: entries of [4-byte length][JSON {t,p,s}][s bytes of file], ending with one {t:'end'} entry.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, open, readdir, rename, rm, rmdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';

export class BackupError extends Error {}

const MAGIC = Buffer.from('PMBACK01');
const HEADER = 52;
const TAG = 16;
/** Written last by a restore, so a half-finished one is never mistaken for a good one (scripts/start-live.sh looks for it). */
export const RESTORED_MARKER = '.restore-complete';
export const MIN_PASSPHRASE = 16;

interface Entry { t: 'meta' | 'dir' | 'file' | 'end'; p?: string; s?: number; createdAt?: string; files?: number }
export interface BackupSummary { createdAt: string; files: number }
/** One folder to put in: where it is now, and what it's called in the backup. */
export interface Source { from: string; as: string; skip?: (name: string) => boolean }

async function derive(passphrase: string, salt: Buffer): Promise<{ key: Buffer; check: Buffer }> {
  // 32MB for a moment: slow to guess, and still fits the small server.
  const out = await new Promise<Buffer>((res, rej) => scrypt(passphrase, salt, 48, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));
  return { key: out.subarray(0, 32), check: out.subarray(32) };
}

function frame(e: Entry): Buffer {
  const json = Buffer.from(JSON.stringify(e));
  const len = Buffer.alloc(4);
  len.writeUInt32BE(json.length);
  return Buffer.concat([len, json]);
}

const gone = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';

async function* walk(dir: string, as: string, skip?: Source['skip']): AsyncGenerator<{ dir: boolean; from: string; as: string }> {
  let names;
  try { names = await readdir(dir, { withFileTypes: true }); } catch (e) { if (gone(e)) return; throw e; }
  yield { dir: true, from: dir, as };
  for (const n of names) {
    if (skip?.(n.name)) continue;
    const next = { from: path.join(dir, n.name), as: `${as}/${n.name}` };
    if (n.isDirectory()) yield* walk(next.from, next.as);
    else if (n.isFile()) yield { dir: false, ...next };
  }
}

async function* bundle(sources: Source[], createdAt: string): AsyncGenerator<Buffer> {
  yield frame({ t: 'meta', createdAt });
  let files = 0;
  for (const src of sources) {
    for await (const item of walk(src.from, src.as, src.skip)) {
      if (item.dir) { yield frame({ t: 'dir', p: item.as }); continue; }
      let fh;
      // A photo can be tidied away while we're reading the folder: that's fine, it's simply not in this backup.
      try { fh = await open(item.from, 'r'); } catch (e) { if (gone(e)) continue; throw e; }
      try {
        const size = (await fh.stat()).size;
        yield frame({ t: 'file', p: item.as, s: size });
        let read = 0;
        if (size) for await (const chunk of fh.createReadStream({ start: 0, end: size - 1, autoClose: false })) { read += (chunk as Buffer).length; yield chunk as Buffer; }
        if (read !== size) throw new BackupError('A file changed while it was being backed up');
        files++;
      } finally { await fh.close(); }
    }
  }
  yield frame({ t: 'end', files });
}

/** Write a backup to `file` and make sure it's really on the disk. The caller gives it its final name. */
export async function writeBackupFile(file: string, sources: Source[], passphrase: string, createdAt: Date): Promise<{ sha256: string; size: number }> {
  const salt = randomBytes(16), iv = randomBytes(12);
  const { key, check } = await derive(passphrase, salt);
  const header = Buffer.concat([MAGIC, salt, iv, check]);
  const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(header);
  const hash = createHash('sha256');
  let size = 0;
  await pipeline(
    Readable.from(bundle(sources, createdAt.toISOString()), { objectMode: false }),
    createGzip(),
    async function* (plain: AsyncIterable<Buffer>) {
      const out = (b: Buffer) => { hash.update(b); size += b.length; return b; };
      yield out(header);
      for await (const c of plain) yield out(cipher.update(c));
      yield out(Buffer.concat([cipher.final(), cipher.getAuthTag()]));
    },
    createWriteStream(file, { mode: 0o600, flush: true }),
  );
  return { sha256: hash.digest('hex'), size };
}

/** The opened contents as a stream. Nothing in it can be trusted until the stream has ended without an error. */
async function opened(file: string, passphrase: string) {
  const { size } = await stat(file);
  const damaged = () => new BackupError('This backup is damaged or incomplete, so it can’t be used. Try another copy.');
  if (size <= HEADER + TAG) throw damaged();
  const header = Buffer.alloc(HEADER), tag = Buffer.alloc(TAG);
  const fh = await open(file, 'r');
  try { await fh.read(header, 0, HEADER, 0); await fh.read(tag, 0, TAG, size - TAG); } finally { await fh.close(); }
  if (!header.subarray(0, 8).equals(MAGIC)) throw new BackupError('That isn’t a Plumbers Mate backup file.');
  const { key, check } = await derive(passphrase, header.subarray(8, 24));
  if (!timingSafeEqual(check, header.subarray(36, 52))) throw new BackupError('Wrong passphrase for this backup (or the start of the file is damaged).');
  const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(24, 36)).setAAD(header).setAuthTag(tag);
  return { damaged, body: createReadStream(file, { start: HEADER, end: size - TAG - 1 }), decipher };
}

/** Reads the whole file and checks the seal, writing nothing. Throws a BackupError saying what's wrong. */
export async function verifyBackupFile(file: string, passphrase: string): Promise<void> {
  const { body, decipher, damaged } = await opened(file, passphrase);
  try {
    await pipeline(body, decipher, async (src: AsyncIterable<Buffer>) => { for await (const c of src) void c; });
  } catch (e) { if ((e as NodeJS.ErrnoException).code) throw e; throw damaged(); }
}

/** Hands out exact amounts from a stream of chunks. */
class Reader {
  private buf: Buffer = Buffer.alloc(0);
  constructor(private it: AsyncIterator<Buffer>) {}
  async *take(n: number): AsyncGenerator<Buffer> {
    while (n > 0) {
      if (!this.buf.length) {
        const r = await this.it.next();
        if (r.done) throw new BackupError('The backup ends too soon');
        this.buf = r.value;
      }
      const part = this.buf.subarray(0, n);
      this.buf = this.buf.subarray(part.length);
      n -= part.length;
      yield part;
    }
  }
  async exactly(n: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    for await (const p of this.take(n)) parts.push(p);
    return Buffer.concat(parts);
  }
}

/** Resolves when `dir` doesn't exist or has nothing in it; otherwise throws. */
export async function mustBeEmpty(dir: string): Promise<void> {
  let names: string[];
  try { names = await readdir(dir); } catch (e) { if (gone(e)) return; throw e; }
  if (names.length) throw new BackupError(`${dir} already has something in it. A restore only goes into a new or empty folder.`);
}

/**
 * Put a backup back into a new or empty folder. The seal is checked over the whole file first, then it's unpacked next
 * door and moved into place in one go, so `into` is either complete or untouched.
 */
export async function restoreBackupFile(file: string, into: string, passphrase: string): Promise<BackupSummary> {
  const target = path.resolve(into);
  await mustBeEmpty(target);
  await verifyBackupFile(file, passphrase);
  const { body, decipher } = await opened(file, passphrase);
  const work = `${target}.unpacking-${randomBytes(4).toString('hex')}`;
  const at = (p: string) => {
    const full = path.resolve(work, p);
    if (!full.startsWith(work + path.sep)) throw new BackupError('The backup has a file with a bad name');
    return full;
  };
  let summary: BackupSummary | null = null;
  try {
    await mkdir(work, { recursive: true, mode: 0o700 });
    await pipeline(body, decipher, createGunzip(), async (src: AsyncIterable<Buffer>) => {
      const r = new Reader(src[Symbol.asyncIterator]());
      let createdAt = '', files = 0;
      for (;;) {
        const e = JSON.parse((await r.exactly((await r.exactly(4)).readUInt32BE())).toString('utf8')) as Entry;
        if (e.t === 'end') {
          if (e.files !== files) throw new BackupError('The backup has files missing');
          summary = { createdAt, files };
          return;
        }
        if (e.t === 'meta') createdAt = e.createdAt ?? '';
        else if (e.t === 'dir') await mkdir(at(e.p!), { recursive: true, mode: 0o700 });
        else {
          await pipeline(Readable.from(r.take(e.s!), { objectMode: false }), createWriteStream(at(e.p!), { mode: 0o600, flags: 'wx' }));
          files++;
        }
      }
    });
    if (!summary) throw new BackupError('The backup ends too soon');
    if (!(await lstat(path.join(work, 'pg', 'PG_VERSION')).catch(() => null))) throw new BackupError('There is no database in this backup');
    await (await open(path.join(work, RESTORED_MARKER), 'w')).close();
    // An empty folder may already be there; rmdir only ever removes an empty one.
    await rmdir(target).catch((e) => { if (!gone(e)) throw e; });
    await rename(work, target);
    return summary;
  } catch (e) {
    await rm(work, { recursive: true, force: true });
    throw e;
  }
}
