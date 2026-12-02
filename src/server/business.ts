import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { businessDetails, type Engineer } from '@/db/schema';
import { BusinessDetailsSchema, DEFAULT_BUSINESS, demoBusinessDetails, withAddressFromBoxes, type BusinessDetails } from '@/domain/business';
import { isDemo } from './demo';

/** The engineer's saved business details, or null if they haven't filled them in yet. */
export async function getBusinessDetails(db: Db, engId: string): Promise<BusinessDetails | null> {
  const [row] = await withTenant(db, engId, (tx) => tx.select().from(businessDetails).where(eq(businessDetails.engineerId, engId)));
  return row ? { ...DEFAULT_BUSINESS, ...row.details } : null;
}

/** What to show in the form: saved details, else a starting point from what we already know (demo: a fake set). */
export async function businessFormValues(db: Db, eng: Engineer): Promise<BusinessDetails> {
  const saved = await getBusinessDetails(db, eng.id);
  if (saved) return saved;
  if (isDemo()) return demoBusinessDetails();
  return { ...DEFAULT_BUSINESS, tradingName: eng.businessName, gasSafeNumber: eng.gasSafeNumber, engineerName: eng.branding.ownerFirstName, phone: eng.mobileNumber };
}

export async function saveBusinessDetails(db: Db, engId: string, input: unknown): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const parsed = BusinessDetailsSchema.safeParse(input && typeof input === 'object' ? withAddressFromBoxes(input as Record<string, unknown>) : input);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { ok: false, errors };
  }
  const details = parsed.data;
  await withTenant(db, engId, (tx) =>
    tx.insert(businessDetails).values({ engineerId: engId, details, updatedAt: new Date() }).onConflictDoUpdate({ target: businessDetails.engineerId, set: { details, updatedAt: new Date() } }),
  );
  return { ok: true };
}
