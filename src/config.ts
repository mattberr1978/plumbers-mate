import path from 'node:path';
import { z } from 'zod';

const schema = z.object({
  PROVIDERS: z.string().default('fake'),
  SESSION_SECRET: z.string().min(16).default('dev-only-session-secret-change-me'),
  ADMIN_PASSWORD: z.string().default('admin'),
  APP_URL: z.string().default('http://localhost:3000'),
  DATA_DIR: z.string().default('.data'),
  CRON_SECRET: z.string().default('dev-cron-secret'),
});

export type Config = z.infer<typeof schema>;

const DEFAULTS = { SESSION_SECRET: 'dev-only-session-secret-change-me', ADMIN_PASSWORD: 'admin', CRON_SECRET: 'dev-cron-secret' } as const;

export function config(): Config {
  const c = schema.parse(process.env);
  if (process.env.NODE_ENV === 'production') {
    const weak = (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).filter((k) => !process.env[k] || c[k] === DEFAULTS[k]);
    if (weak.length) throw new Error(`Set real values for ${weak.join(', ')} before running in production`);
  }
  return c;
}

/** Where demo data lives. An absolute DATA_DIR (e.g. a mounted disk) is used as-is; a relative one sits in the app folder. */
export function dataPath(sub: string, dataDir: string = config().DATA_DIR): string {
  return path.resolve(process.cwd(), dataDir, sub);
}
