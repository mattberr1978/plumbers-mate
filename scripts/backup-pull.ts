/**
 * Copy the live app's newest backup to this Mac:
 *
 *   npm run backup:pull -- --url https://plumbers-mate-live.onrender.com
 *
 * Saves to ~/PlumbersMateBackups (or --out <folder>). The file stays encrypted: opening it needs the backup
 * passphrase. Asks for the admin password, or reads ADMIN_PASSWORD from your shell.
 */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { askHidden } from './add-engineer';

const NAME = /^plumbers-mate-\d{8}T\d{6}Z\.pmbackup$/;

/** Downloads the newest backup, checks its size and checksum, and only then gives it its proper name. */
export async function pullBackup(o: { url: string; password: string; out: string; fetch?: (url: string, init: RequestInit) => Promise<Response> }): Promise<{ file: string; createdAt: string; size: number }> {
  const base = new URL(o.url);
  if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('The address must start with https://');
  const res = await (o.fetch ?? fetch)(new URL('/api/admin/backup', base).href, {
    headers: { authorization: `Basic ${Buffer.from(`matt:${o.password}`).toString('base64')}` },
    redirect: 'error',
  });
  if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `The app answered ${res.status}`);
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? '';
  const want = res.headers.get('x-backup-sha256') ?? '';
  if (!NAME.test(name) || !/^[0-9a-f]{64}$/.test(want)) throw new Error('That address didn’t send a backup. Is it the live app?');

  await mkdir(o.out, { recursive: true, mode: 0o700 });
  const file = path.join(o.out, name);
  const part = `${file}.part`;
  const hash = createHash('sha256');
  let size = 0;
  try {
    await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), async function* (src: AsyncIterable<Buffer>) {
      for await (const c of src) { hash.update(c); size += c.length; yield c; }
    }, createWriteStream(part, { mode: 0o600, flush: true }));
    if (hash.digest('hex') !== want) throw new Error('The download is damaged (checksum doesn’t match), so it wasn’t kept. Try again.');
    await rename(part, file);
  } catch (e) {
    await rm(part, { force: true });
    throw e;
  }
  return { file, createdAt: res.headers.get('x-backup-created') ?? '', size };
}

async function main() {
  const { values } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' } }, strict: true });
  if (!values.url) throw new Error('Say which app: npm run backup:pull -- --url https://plumbers-mate-live.onrender.com');
  const out = path.resolve(values.out ?? path.join(homedir(), 'PlumbersMateBackups'));
  const password = process.env.ADMIN_PASSWORD || (await askHidden('Admin password for the live copy: '));
  const got = await pullBackup({ url: values.url, password, out });
  console.log(`\n✓ Saved ${got.file} (${(got.size / 1024 / 1024).toFixed(1)}MB, checksum matches)`);
  console.log(`  Backed up ${new Date(got.createdAt).toLocaleString('en-GB', { timeZone: 'Europe/London' })}`);
  if (Date.now() - Date.parse(got.createdAt) > 36 * 60 * 60 * 1000) console.log('  ✗ That is more than 36 hours old – the daily backup may have stopped. See docs/runbook.md.');
  const kept = (await readdir(out)).filter((n) => NAME.test(n)).length;
  if (kept > 5) console.log(`  You have ${kept} copies here. Keep the newest 5 and delete the rest: they hold customers' details.`);
}

if (process.argv[1]?.endsWith('backup-pull.ts')) main().catch((e) => { console.error(`\n✗ ${e instanceof Error ? e.message : e}`); process.exit(1); });
