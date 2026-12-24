/**
 * Unpack a backup into a NEW or EMPTY folder (it refuses anything else):
 *
 *   npm run backup:restore -- --file ~/PlumbersMateBackups/plumbers-mate-….pmbackup --into .data-restore
 *
 * Asks for the backup passphrase, or reads BACKUP_PASSPHRASE from your shell. Works on a laptop or the Render shell.
 */
import path from 'node:path';
import { parseArgs } from 'node:util';
import { mustBeEmpty, restoreBackupFile } from '../src/server/backup-file';
import { askHidden } from './add-engineer';

async function main() {
  const { values } = parseArgs({ options: { file: { type: 'string' }, into: { type: 'string' } }, strict: true });
  if (!values.file || !values.into) throw new Error('Say which backup and where to: npm run backup:restore -- --file <backup> --into <new folder>');
  const into = path.resolve(values.into);
  await mustBeEmpty(into);
  if (!process.env.BACKUP_PASSPHRASE && !process.stdin.isTTY) throw new Error('BACKUP_PASSPHRASE is not set');
  const passphrase = process.env.BACKUP_PASSPHRASE || (await askHidden('Backup passphrase: '));
  const r = await restoreBackupFile(path.resolve(values.file), into, passphrase);
  console.log(`\n✓ Restored ${r.files} files into ${into}`);
  console.log(`  Backed up ${new Date(r.createdAt).toLocaleString('en-GB', { timeZone: 'Europe/London' })}`);
}

if (process.argv[1]?.endsWith('backup-restore.ts')) main().catch((e) => { console.error(`\n✗ ${e instanceof Error ? e.message : e}`); process.exit(1); });
