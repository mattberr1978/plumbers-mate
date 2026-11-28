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
export function config(): Config {
  return schema.parse(process.env);
}
