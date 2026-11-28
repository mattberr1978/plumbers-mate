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
    const rows = await withTenant(db, gary.id, (tx) => tx.select().from(enquiries));
    expect(rows).toHaveLength(31);
  });

  it('reads the demo week like real voicemails: names, summaries, flags, and older non-urgent jobs done', async () => {
    const db = await createTestDb();
    await seedDemo(db);
    const gary = (await db.select().from(engineers)).find((e) => e.slug === 'gary-gas')!;
    const rows = await withTenant(db, gary.id, (tx) => tx.select().from(enquiries));
    const tom = rows.find((r) => r.customerName === 'Tom Reed')!;
    expect(tom.jobType).toBe('install');
    expect(tom.summary).toMatch(/^Looking for a quote/);
    expect(tom.areaName).toBeTruthy();
    expect(rows.filter((r) => r.flags.includes('gas_smell')).every((r) => r.status === 'open')).toBe(true);
    const open = rows.filter((r) => r.status === 'open').length;
    expect(open).toBeGreaterThan(10);
    expect(open).toBeLessThan(31);
    expect(rows.some((r) => r.source === 'missed_call')).toBe(true);
  });
});
