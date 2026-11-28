import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    env: { PROVIDERS: 'fake', SESSION_SECRET: 'test-secret-test-secret-test-secret!!', ADMIN_PASSWORD: 'admin', APP_URL: 'http://localhost:3000', DATA_DIR: '.data-test', CRON_SECRET: 'cron' },
  },
});
