import path from 'node:path';
import { z } from 'zod';

const schema = z.object({
  PROVIDERS: z.string().default('fake'),
  SESSION_SECRET: z.string().min(16).default('dev-only-session-secret-change-me'),
  ADMIN_PASSWORD: z.string().default('admin'),
  APP_URL: z.string().optional(),
  DATA_DIR: z.string().default('.data'),
  CRON_SECRET: z.string().default('dev-cron-secret'),
  /** Checks webhooks really come from Twilio. Set in Render's settings only – never in code. */
  TWILIO_AUTH_TOKEN: z.string().optional(),
  /** T1: real phones (PROVIDERS=twilio). All four are needed then; set in Render's settings only – never in code. */
  TWILIO_ACCOUNT_SID: z.string().optional(),
  /** The Twilio number Matt's alerts and his own texts come from (for the pilot, the same as the engineer's business number). */
  TWILIO_NUMBER: z.string().optional(),
  /** Matt's mobile: gets one text when a daily text limit is hit. */
  OWNER_ALERT_NUMBER: z.string().optional(),
  /** SR3: "live" = real map points (postcodes.io) and road times (OpenRouteService, if its key is set). Anything else = the demo's fake. */
  GEO: z.string().default('fake'),
  /** Front page on the live copy: where "Have a look round the demo" goes (the demo site). Missing = no demo button. */
  DEMO_URL: z.string().url().optional(),
  /** SR3: OpenRouteService key and address. Set in Render's settings only – never in code. Without both, times are "about". */
  OPENROUTESERVICE_API_KEY: z.string().optional(),
  OPENROUTESERVICE_URL: z.string().optional(),
  /** Locks the daily backup (16+ characters). Set in Render's settings only – never in code. Missing = no backups are made or served. */
  BACKUP_PASSPHRASE: z.string().optional(),
  /** Matt's mobile for "the app needs a look" texts. Set in Render's settings only. Missing = no alerts. */
  ALERT_MOBILE: z.string().optional(),
});

export type Config = Omit<z.infer<typeof schema>, 'APP_URL'> & { APP_URL: string };

const DEFAULTS = { SESSION_SECRET: 'dev-only-session-secret-change-me', ADMIN_PASSWORD: 'admin', CRON_SECRET: 'dev-cron-secret' } as const;

export function config(): Config {
  const parsed = schema.parse(process.env);
  // Render sets RENDER_EXTERNAL_URL automatically, so links work there even if APP_URL isn't set.
  const c: Config = { ...parsed, APP_URL: parsed.APP_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:3000' };
  if (process.env.NODE_ENV === 'production') {
    const weak: string[] = (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).filter((k) => !process.env[k] || c[k] === DEFAULTS[k]);
    if (c.PROVIDERS !== 'fake') weak.push(...missingLiveSettings(c));
    if (weak.length) throw new Error(`Set real values for ${weak.join(', ')} before running in production`);
  }
  return c;
}

/** Settings real phones can't work without, as plain names (never values). A wrong shape counts as missing. */
export function missingLiveSettings(c: Config): string[] {
  const phone = (v?: string) => /^\+447\d{9}$/.test(v ?? '');
  const out: string[] = [];
  if (!/^AC[0-9a-f]{32}$/i.test(c.TWILIO_ACCOUNT_SID ?? '')) out.push('TWILIO_ACCOUNT_SID (starts AC)');
  if (!c.TWILIO_AUTH_TOKEN) out.push('TWILIO_AUTH_TOKEN');
  if (!phone(c.TWILIO_NUMBER)) out.push('TWILIO_NUMBER (like +447…, no spaces)');
  if (!phone(c.OWNER_ALERT_NUMBER)) out.push('OWNER_ALERT_NUMBER (like +447…, no spaces)');
  if (!/^https:\/\//.test(c.APP_URL)) out.push('APP_URL (starts https://)');
  return out;
}

/** Where demo data lives. An absolute DATA_DIR (e.g. a mounted disk) is used as-is; a relative one sits in the app folder. */
export function dataPath(sub: string, dataDir: string = config().DATA_DIR): string {
  return path.resolve(process.cwd(), dataDir, sub);
}
