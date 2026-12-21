import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { businessDetails, type Engineer } from '@/db/schema';
import { BusinessDetailsSchema, DEFAULT_BUSINESS, demoBusinessDetails, withAddressFromBoxes, type BusinessDetails } from '@/domain/business';
import { isDemo } from './demo';

/** UX3: whatever has been saved so far, even if only some sections are filled in (null = nothing saved). */
export async function getSavedBusiness(db: Db, engId: string): Promise<BusinessDetails | null> {
  const [row] = await withTenant(db, engId, (tx) => tx.select().from(businessDetails).where(eq(businessDetails.engineerId, engId)));
  return row ? { ...DEFAULT_BUSINESS, ...row.details } : null;
}

/** The engineer's saved business details, or null if they haven't filled them in yet (UX3: all the must-haves, not just one section). */
export async function getBusinessDetails(db: Db, engId: string): Promise<BusinessDetails | null> {
  const saved = await getSavedBusiness(db, engId);
  return saved && BusinessDetailsSchema.safeParse(saved).success ? saved : null;
}

/** What to show in the form: saved details, else a starting point from what we already know (demo: a fake set). */
export async function businessFormValues(db: Db, eng: Engineer): Promise<BusinessDetails> {
  const saved = await getSavedBusiness(db, eng.id);
  if (saved) return saved;
  if (isDemo()) return demoBusinessDetails();
  return { ...DEFAULT_BUSINESS, tradingName: eng.businessName, gasSafeNumber: eng.gasSafeNumber, engineerName: eng.branding.ownerFirstName, phone: eng.mobileNumber };
}

export type SaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

const errorsOf = (issues: { path: PropertyKey[]; message: string }[]) => {
  const errors: Record<string, string> = {};
  for (const i of issues) errors[String(i.path[0])] ??= i.message;
  return errors;
};
const store = (db: Db, engId: string, details: BusinessDetails) =>
  withTenant(db, engId, (tx) =>
    tx.insert(businessDetails).values({ engineerId: engId, details, updatedAt: new Date() }).onConflictDoUpdate({ target: businessDetails.engineerId, set: { details, updatedAt: new Date() } }),
  );

export async function saveBusinessDetails(db: Db, engId: string, input: unknown): Promise<SaveResult> {
  const parsed = BusinessDetailsSchema.safeParse(input && typeof input === 'object' ? withAddressFromBoxes(input as Record<string, unknown>) : input);
  if (!parsed.success) return { ok: false, errors: errorsOf(parsed.error.issues) };
  await store(db, engId, parsed.data);
  return { ok: true };
}

// ---- UX3: four short sections instead of one long form ----

export type BusinessSection = 'your-business' | 'gas-safe' | 'getting-paid' | 'logo';
type Key = keyof BusinessDetails;

/** Each section: its fields (checked with the same rules as the whole form) and what must be filled for its tick. */
export const BUSINESS_SECTIONS: { key: BusinessSection; title: string; fields: Key[]; needs: Key[]; summary: (d: BusinessDetails) => string; todo: string }[] = [
  {
    key: 'your-business', title: 'Your business',
    fields: ['tradingName', 'companyName', 'companyNumber', 'address', 'addressLine1', 'addressLine2', 'addressTown', 'addressPostcode', 'phone', 'email'],
    needs: ['tradingName', 'address', 'phone'],
    summary: (d) => [d.tradingName, d.addressPostcode, d.phone].filter(Boolean).join(' · '),
    todo: 'Name, address, phone and email',
  },
  {
    key: 'gas-safe', title: 'Gas Safe',
    fields: ['gasSafeNumber', 'engineerName', 'licenceNumber'],
    needs: ['gasSafeNumber', 'engineerName'],
    summary: (d) => `Number ${d.gasSafeNumber} · ${d.engineerName}`,
    todo: 'Your registration number and name',
  },
  {
    key: 'getting-paid', title: 'Getting paid',
    fields: ['bankName', 'accountName', 'sortCode', 'accountNumber', 'paymentTermsDays', 'vatRegistered', 'vatNumber', 'accountantEmail'],
    // Assumed: the tick needs the sort code and account number – the bits a customer needs to pay by bank transfer.
    needs: ['sortCode', 'accountNumber'],
    summary: (d) => [d.bankName, `pay within ${d.paymentTermsDays} days`, d.vatRegistered ? 'VAT registered' : ''].filter(Boolean).join(' · '),
    todo: 'Bank details, when to pay, VAT',
  },
  {
    key: 'logo', title: 'Logo',
    fields: ['logo'],
    needs: ['logo'],
    summary: () => 'Printed top right on your documents',
    todo: 'Optional – printed top right on your documents',
  },
];

export const businessSection = (key: string) => BUSINESS_SECTIONS.find((s) => s.key === key);
const pickOf = (fields: Key[]) => BusinessDetailsSchema.pick(Object.fromEntries(fields.map((f) => [f, true])) as Partial<Record<Key, true>>);

function sectionDone(s: (typeof BUSINESS_SECTIONS)[number], d: BusinessDetails | null): boolean {
  if (!d) return false;
  return s.needs.every((k) => d[k] !== '' && d[k] != null) && pickOf(s.fields).safeParse(d).success;
}

/** The hub's four rows, each with a tick when complete. */
export function businessChecklist(d: BusinessDetails | null) {
  return BUSINESS_SECTIONS.map((s) => {
    const done = sectionDone(s, d);
    return { key: s.key, title: s.title, href: `/inbox/settings/business/${s.key}`, done, sub: done && d ? s.summary(d) : s.todo };
  });
}

/** Where "fill in your business details" goes: the first section without a tick (all ticked = the hub). */
export function firstIncompleteBusinessHref(d: BusinessDetails | null): string {
  return businessChecklist(d).find((r) => !r.done)?.href ?? '/inbox/settings/business';
}

/**
 * Save one section's fields with the same rules as the whole form, keeping everything else as it was.
 * The first save starts from what the form would have shown (`base`, else businessFormValues).
 */
export async function saveBusinessSection(db: Db, eng: Engineer, key: BusinessSection, input: Record<string, unknown>, base?: BusinessDetails): Promise<SaveResult> {
  const s = businessSection(key);
  if (!s) return { ok: false, errors: {} };
  const own = Object.fromEntries(Object.entries(key === 'your-business' ? withAddressFromBoxes(input) : input).filter(([k]) => s.fields.includes(k as Key)));
  const parsed = pickOf(s.fields).safeParse(own);
  if (!parsed.success) return { ok: false, errors: errorsOf(parsed.error.issues) };
  const start = (await getSavedBusiness(db, eng.id)) ?? base ?? (await businessFormValues(db, eng));
  await store(db, eng.id, { ...start, ...parsed.data });
  return { ok: true };
}
