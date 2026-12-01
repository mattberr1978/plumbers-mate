import { and, desc, eq, inArray } from 'drizzle-orm';
import { withTenant, type Db } from '@/db/client';
import { enquiries, type Enquiry } from '@/db/schema';
import type { SeenBefore } from '@/domain/repeat';

/**
 * For each enquiry, what we know about earlier enquiries from the same phone number.
 * Only this engineer's own enquiries are looked at (row-level security plus an explicit filter).
 * Withheld or missing numbers never match. Enquiries with no earlier match are left out of the map.
 */
export async function seenBefore(
  db: Db,
  engId: string,
  list: Pick<Enquiry, 'id' | 'customerPhone' | 'phoneKind' | 'createdAt'>[],
): Promise<Map<string, SeenBefore>> {
  const out = new Map<string, SeenBefore>();
  const phones = [...new Set(list.filter((e) => e.phoneKind !== 'withheld' && e.customerPhone).map((e) => e.customerPhone!))];
  if (phones.length === 0) return out;
  const all = await withTenant(db, engId, (tx) =>
    tx
      .select({ id: enquiries.id, phone: enquiries.customerPhone, jobType: enquiries.jobType, createdAt: enquiries.createdAt })
      .from(enquiries)
      .where(and(eq(enquiries.engineerId, engId), inArray(enquiries.customerPhone, phones)))
      .orderBy(desc(enquiries.createdAt)),
  );
  for (const e of list) {
    if (e.phoneKind === 'withheld' || !e.customerPhone) continue;
    // <= (not <) because the phone simulator freezes the clock, so demo enquiries can share a timestamp.
    const earlier = all.filter((o) => o.phone === e.customerPhone && o.id !== e.id && o.createdAt <= e.createdAt);
    if (earlier.length === 0) continue;
    const last = earlier[0];
    out.set(e.id, { count: earlier.length, lastId: last.id, lastJobType: last.jobType, lastAt: last.createdAt });
  }
  return out;
}
