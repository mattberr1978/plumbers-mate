import { it, expect } from 'vitest';
import { createTestDb } from '@/db/client';
import { checkHealth } from '@/server/health';

it('reports healthy when the database answers', async () => {
  expect(await checkHealth(await createTestDb())).toEqual({ ok: true });
});
