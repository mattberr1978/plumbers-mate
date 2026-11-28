import { describe, it, expect } from 'vitest';
import { createTestDb, withTenant } from '@/db/client';
import { engineers, enquiries } from '@/db/schema';
import { seedDemo } from '@/db/seed';

describe('seedDemo', () => {
  it('seeds Gary Gas with sample enquiries once, and is a no-op afterwards', async () => {
    const db = await createTestDb();
    expect(await seedDemo(db)).toBe(true);
    expect(await seedDemo(db)).toBe(false);
    const engs = await db.select().from(engineers);
    expect(engs.map((e) => e.slug).sort()).toEqual(['demo-heating', 'gary-gas']);
    const gary = engs.find((e) => e.slug === 'gary-gas')!;
    expect(await withTenant(db, gary.id, (tx) => tx.select().from(enquiries))).toHaveLength(6);
  });
});
