import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb } from '@/db/client';
import { certReminders, customers, documents, engineers } from '@/db/schema';
import { seedDemo } from '@/db/seed';
import { roundsSummary } from '@/db/seed-rounds';
import { comingRoundDays } from '@/server/rounds';
import { createFakeProviders } from '@/providers';
import { systemClock } from '@/domain/time';

describe('rounds demo data', () => {
  it('the demo has customers, last year\'s records and round visits in every state', async () => {
    const db = await createTestDb();
    await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
    await seedDemo(db);
    const [gary] = await db.select().from(engineers);
    expect(await db.select().from(documents)).toHaveLength(39);
    expect(await db.select().from(customers)).toHaveLength(33);
    const s = await roundsSummary(db, gary);
    expect(s.booked + s.pencilled).toBe(39);
    expect(s.booked).toBeGreaterThan(10);
    const states = (await db.select().from(certReminders)).map((r) => r.status);
    for (const st of ['offered', 'replied', 'choosing', 'unanswered']) expect(states).toContain(st);
    const days = await comingRoundDays(db, createFakeProviders(db), gary, systemClock);
    expect(days.filter((d) => d.booked + d.pencilled > 0).length).toBeGreaterThan(5);
  }, 60_000);
});
