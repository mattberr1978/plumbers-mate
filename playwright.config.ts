import { defineConfig } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  // The dev server compiles each page on first visit, which can take several seconds.
  expect: { timeout: 30_000 },
  use: { baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure' },
  webServer: {
    command: `rm -rf .data-e2e && DATA_DIR=.data-e2e npx tsx src/db/seed.ts && NEXT_DIST_DIR=.next-e2e DATA_DIR=.data-e2e APP_URL=http://localhost:${PORT} npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/`,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
