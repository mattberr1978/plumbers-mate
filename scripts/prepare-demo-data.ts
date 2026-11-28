/**
 * Build-time: create a ready-made demo database (with sample data) in .demo-template.
 * Creating a database from scratch needs ~800MB, more than a 512MB server has, so Render
 * does it during the build and the app copies the result onto its disk at first start.
 */
import { rmSync, writeFileSync } from 'node:fs';

async function main() {
  const dir = '.demo-template';
  rmSync(dir, { recursive: true, force: true });
  process.env.DATA_DIR = dir;
  const { getDb } = await import('../src/db/client');
  const { seedDemo } = await import('../src/db/seed');
  const db = await getDb();
  await seedDemo(db);
  await (db as unknown as { $client: { close(): Promise<void> } }).$client.close();
  // Marker the start script checks, so a half-made database left on the disk gets replaced.
  writeFileSync(`${dir}/.demo-ready`, new Date().toISOString());
  console.log(`Demo database ready in ${dir}`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
