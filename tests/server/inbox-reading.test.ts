import { it, expect } from 'vitest';
import { createTestDb, withTenant } from '@/db/client';
import { enquiries } from '@/db/schema';
import { fixedClock } from '@/domain/time';
import { listInbox } from '@/server/inbox';
import { insertEngineer } from '../helpers';

it('inbox rows carry the reader summary and flags', async () => {
  const db = await createTestDb();
  const eng = await insertEngineer(db);
  await withTenant(db, eng.id, (tx) => tx.insert(enquiries).values({ engineerId: eng.id, source: 'call', urgency: 1, phoneKind: 'mobile', installToken: 'r1', customerName: 'Mrs Patel', summary: 'Combi not firing', flags: ['no_heat', 'vulnerable'] }));
  const [row] = await listInbox(db, eng.id, fixedClock('2026-12-02T15:00:00Z'));
  expect(row).toMatchObject({ name: 'Mrs Patel', summary: 'Combi not firing', flags: ['no_heat', 'vulnerable'] });
});
