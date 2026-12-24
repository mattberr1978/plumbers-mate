import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import * as schema from './schema';
import { dataPath } from '@/config';

export type Db = PgliteDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const MIGRATIONS_DIR = path.join(process.cwd(), 'src/db/migrations');

async function migrate(pg: PGlite) {
  await pg.exec('CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
  const done = new Set((await pg.query<{ name: string }>('SELECT name FROM _migrations')).rows.map((r) => r.name));
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    await pg.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
    await pg.query('INSERT INTO _migrations (name) VALUES ($1)', [file]);
  }
}

// Small buffers keep the embedded demo database at ~150MB so the app fits a 512MB server.
const LOW_MEMORY_CONF = ['shared_buffers=16MB', 'work_mem=1MB', 'maintenance_work_mem=8MB', 'wal_buffers=1MB', 'temp_buffers=1MB'];

async function open(dataDir?: string): Promise<Db> {
  const pg = dataDir ? new PGlite(dataDir, { postgresqlconf: LOW_MEMORY_CONF }) : new PGlite({ postgresqlconf: LOW_MEMORY_CONF });
  await migrate(pg);
  return drizzle(pg, { schema });
}

let testDb: Promise<Db> | null = null;
/** One migrated in-memory database per test worker, wiped clean on every call. */
export async function createTestDb(): Promise<Db> {
  testDb ??= open();
  const db = await testDb;
  await db.execute(sql`TRUNCATE engineers, sms_log, job_updates, job_guests, properties, customers, business_details, documents, bookings, enquiries, messages, call_logs, processed_events, opt_outs, login_codes, sim_outbox, surveys, referral_leads, job_tasks, job_viewers, route_stops, route_days CASCADE`);
  return db;
}

const g = globalThis as unknown as { __pmDb?: Promise<Db> };
export function getDb(): Promise<Db> {
  if (!g.__pmDb) {
    const dir = dataPath('pg');
    mkdirSync(dir, { recursive: true });
    g.__pmDb = open(dir);
  }
  return g.__pmDb;
}

/** Run fn as the non-superuser app_tenant role scoped to one engineer, so Postgres RLS applies. */
export function withTenant<T>(db: Db, engineerId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.engineer_id', ${engineerId}, true)`);
    await tx.execute(sql`SET LOCAL ROLE app_tenant`);
    return fn(tx);
  });
}
