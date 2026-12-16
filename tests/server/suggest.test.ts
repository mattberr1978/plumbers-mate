import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb } from '@/db/client';
import { engineers } from '@/db/schema';
import { seedDemo } from '@/db/seed';
import { createFakeProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { jobsByDate, suggestSlots } from '@/server/suggest';

describe('booking help (BS)', () => {
  it('what is on each day, and the best few slots – a Lewisham job puts the Lewisham service day first', async () => {
    const db = await createTestDb();
    await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
    await seedDemo(db);
    const [gary] = await db.select().from(engineers);
    const byDate = await jobsByDate(db, gary, systemClock);
    expect(Object.keys(byDate).length).toBeGreaterThan(3);
    const day = Object.values(byDate)[0];
    expect(day.map((j) => j.startMin)).toEqual([...day.map((j) => j.startMin)].sort((a, b) => a - b));
    const s = await suggestSlots(db, createFakeProviders(db), gary, { postcode: 'SE13 5AA', length: 60 }, systemClock);
    expect(s.length).toBeGreaterThan(0);
    expect(s.length).toBeLessThanOrEqual(3);
    expect(s[0].time).toMatch(/^\d{2}:\d{2}$/);
    // Thursday is Lewisham's service day in the demo; when one fits in the next fortnight it's top.
    if (s.some((x) => x.service)) expect(s[0].service).toBe(true);
    expect(await suggestSlots(db, createFakeProviders(db), gary, { postcode: 'SE13 5AA', length: 300 }, systemClock)).toEqual([]);
  }, 90_000);
});
