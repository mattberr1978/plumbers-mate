import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb } from '@/db/client';
import { bookings, engineers } from '@/db/schema';
import { seedDemo } from '@/db/seed';
import { createFakeProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { areasOf, diaryDays } from '@/server/diary';
import { getVisit } from '@/server/visits';

describe('the Diary (N4)', () => {
  it('two weeks of days: each says where its jobs are, jobs are in time order, today has the demo list; a visit opens with its state', async () => {
    const db = await createTestDb();
    await db.execute(sql`TRUNCATE geo_points, drive_minutes, day_routes`);
    await seedDemo(db);
    const [gary] = await db.select().from(engineers);
    const p = createFakeProviders(db);
    const days = await diaryDays(db, p, gary, systemClock);
    expect(days.length).toBeGreaterThan(3);
    expect(days.length).toBeLessThanOrEqual(14);
    expect(days.map((d) => d.areas)).toEqual(expect.arrayContaining([expect.stringMatching(/Lee|Blackheath|Lewisham|Eltham/)]));
    for (const d of days) {
      const times = d.jobs.map((j) => j.time ?? '');
      expect(times.filter(Boolean)).toEqual([...times.filter(Boolean)].sort());
    }
    expect(days[0].lists.length + days.flatMap((d) => d.lists).length).toBeGreaterThan(0);
    const visitJob = days.flatMap((d) => d.jobs).find((j) => j.href.startsWith('/inbox/visit/'))!;
    const v = (await getVisit(db, gary, visitJob.bookingId))!;
    expect(v.kind).toMatch(/Boiler service|Gas safety check/);
    expect(['pencilled', 'offered', 'choosing', 'unanswered', 'booked']).toContain(v.state);
    expect(v.address).not.toBe('');
  }, 90_000);

  it('a day\'s areas, in time order, at most three; a visit that was removed is gone', async () => {
    expect(areasOf([{ area: 'SE12 Lee' }, { area: null }, { area: 'SE9 Eltham' }, { area: 'SE12 Lee' }])).toBe('SE12 Lee & SE9 Eltham');
    expect(areasOf([{ area: 'A' }, { area: 'B' }, { area: 'C' }, { area: 'D' }])).toBe('A & B & C');
    expect(areasOf([])).toBeNull();
    const db = await createTestDb();
    await seedDemo(db);
    const [gary] = await db.select().from(engineers);
    const [b] = await db.select().from(bookings).where(sql`${bookings.documentId} is not null`).limit(1);
    await db.update(bookings).set({ status: 'cancelled' }).where(sql`${bookings.id} = ${b.id}`);
    expect(await getVisit(db, gary, b.id)).toBeNull();
  }, 90_000);
});
