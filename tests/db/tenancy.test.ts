import { describe, it, expect } from 'vitest';
import { createTestDb, withTenant } from '@/db/client';
import { enquiries } from '@/db/schema';
import { insertEngineer } from '../helpers';

describe('tenant isolation', () => {
  it('an engineer only sees their own enquiries', async () => {
    const db = await createTestDb();
    const a = await insertEngineer(db, { slug: 'a', businessNumber: '+447700900001' });
    const b = await insertEngineer(db, { slug: 'b', businessNumber: '+447700900002' });
    await withTenant(db, a.id, (tx) => tx.insert(enquiries).values({ engineerId: a.id, source: 'web_form', urgency: 5, phoneKind: 'mobile', installToken: 't1' }));
    await withTenant(db, b.id, (tx) => tx.insert(enquiries).values({ engineerId: b.id, source: 'web_form', urgency: 5, phoneKind: 'mobile', installToken: 't2' }));
    const seenByA = await withTenant(db, a.id, (tx) => tx.select().from(enquiries));
    expect(seenByA).toHaveLength(1);
    expect(seenByA[0].engineerId).toBe(a.id);
  });

  it('a tenant cannot insert a row for another engineer', async () => {
    const db = await createTestDb();
    const a = await insertEngineer(db, { slug: 'a', businessNumber: '+447700900001' });
    const b = await insertEngineer(db, { slug: 'b', businessNumber: '+447700900002' });
    await expect(
      withTenant(db, a.id, (tx) => tx.insert(enquiries).values({ engineerId: b.id, source: 'web_form', urgency: 5, phoneKind: 'mobile', installToken: 't3' })),
    ).rejects.toThrow();
  });
});
