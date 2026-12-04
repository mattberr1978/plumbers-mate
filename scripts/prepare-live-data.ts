/**
 * Build-time for the LIVE copy: an empty, fully set-up database in .live-template – no engineers,
 * no sample enquiries. Creating a database needs more memory than the 512MB server has, so it's made
 * during the build and scripts/start-live.sh copies it onto the disk the very first time only.
 * Real engineers are then added with `npm run add-engineer`.
 */
import { rmSync, writeFileSync } from 'node:fs';

async function main() {
  const dir = '.live-template';
  rmSync(dir, { recursive: true, force: true });
  process.env.DATA_DIR = dir;
  const { getDb } = await import('../src/db/client');
  const db = await getDb();
  await (db as unknown as { $client: { close(): Promise<void> } }).$client.close();
  writeFileSync(`${dir}/.live-template-ready`, 'empty database, migrations applied\n');
  console.log(`Empty live database ready in ${dir}`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
