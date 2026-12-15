/**
 * Build-time: create a ready-made demo database (with sample data) in .demo-template.
 * Creating a database from scratch needs ~800MB, more than a 512MB server has, so Render
 * does it during the build and the app copies the result onto its disk at first start.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

/** Changes whenever the sample data (or the database layout) changes, so the server knows to reinstall it. */
export function demoDataVersion(): string {
  const files = ['src/db/seed.ts', 'src/db/seed-rounds.ts', 'src/db/seed-route.ts', 'data/demo-enquiries.json', ...readdirSync('src/db/migrations').sort().map((f) => `src/db/migrations/${f}`)];
  const h = createHash('sha256');
  for (const f of files) h.update(f).update(readFileSync(f));
  return h.digest('hex').slice(0, 16);
}

async function main() {
  const dir = '.demo-template';
  rmSync(dir, { recursive: true, force: true });
  process.env.DATA_DIR = dir;
  const { getDb } = await import('../src/db/client');
  const { seedDemo } = await import('../src/db/seed');
  const db = await getDb();
  await seedDemo(db);
  await (db as unknown as { $client: { close(): Promise<void> } }).$client.close();
  // Marker the start script checks: a half-made database, or one built from older sample data, gets replaced.
  writeFileSync(`${dir}/.demo-ready`, `${demoDataVersion()}\n`);
  console.log(`Demo database ready in ${dir}`);
}

if (process.argv[1]?.endsWith('prepare-demo-data.ts')) main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
