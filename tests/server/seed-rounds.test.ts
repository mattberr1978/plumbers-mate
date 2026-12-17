import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb } from '@/db/client';
import { bookings, certReminders, customers, documents, engineers } from '@/db/schema';
import { seedDemo } from '@/db/seed';
import { roundsSummary } from '@/db/seed-rounds';

describe('rounds demo data', () => {
  it('the demo has customers, last year\'s records and round visits in every state', async () => {
    const db = await createTestDb();
    await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
    await seedDemo(db);
    const [gary] = await db.select().from(engineers);
    expect(await db.select().from(documents)).toHaveLength(40);
    expect(await db.select().from(customers)).toHaveLength(34);
    const s = await roundsSummary(db, gary);
    expect(s.booked + s.pencilled).toBe(40);
    expect(s.booked).toBeGreaterThan(5);
    const states = (await db.select().from(certReminders)).map((r) => r.status);
    for (const st of ['offered', 'replied', 'choosing', 'unanswered']) expect(states).toContain(st);
    // No service days: visits still group up by area on their own – several days with 3 or more visits.
    const perDay = new Map<string, number>();
    for (const b of await db.select().from(bookings)) if (b.status !== 'cancelled') perDay.set(b.bookedDate, (perDay.get(b.bookedDate) ?? 0) + 1);
    expect([...perDay.values()].filter((n) => n >= 3).length).toBeGreaterThan(3);
  }, 60_000);
});
