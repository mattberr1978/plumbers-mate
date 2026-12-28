/** C7: several properties, one visit (landlords) – which properties can go on a visit, and checking Gary's ticks. */
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { properties, type Engineer, type Enquiry } from '@/db/schema';
import { MAX_VISIT_PROPERTIES, type VisitProperty } from '@/domain/visit';
import { isFeatureOn } from './features';
import { getEnquiry } from './enquiries';

const UUID = /^[0-9a-f-]{36}$/i;
const street = (p: { address: string; line2: string | null }) => [p.address, p.line2].filter((s) => s?.trim()).join(', ');
const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();

export const landlordVisitsOn = (eng: Engineer) => isFeatureOn(eng, 'landlordVisits');

async function otherProperties(db: Db, eng: Engineer, e: Enquiry): Promise<VisitProperty[]> {
  if (!e.customerId) return [];
  const rows = await withTenant(db, eng.id, (tx) =>
    tx.select().from(properties).where(and(eq(properties.customerId, e.customerId!), eq(properties.engineerId, eng.id))).orderBy(asc(properties.createdAt)),
  );
  return rows
    .map((p) => ({ propertyId: p.id, address: street(p), postcode: p.postcode }))
    .filter((p) => !same(e.address, p.address));
}

/** The customer's properties that can join this job's visit (not the job's own address). Empty when the feature is off. */
export async function visitChoices(db: Db, eng: Engineer, enquiryId: string): Promise<VisitProperty[]> {
  if (!landlordVisitsOn(eng)) return [];
  const e = await getEnquiry(db, eng.id, enquiryId);
  return e ? otherProperties(db, eng, e) : [];
}

/** Check Gary's ticks: only this customer's properties, each once, at most 10 on the visit in all. Throws the message to show. */
export async function visitExtras(db: Db, eng: Engineer, e: Enquiry, ids: string[]): Promise<VisitProperty[]> {
  const wanted = [...new Set(ids)];
  if (!wanted.length) return [];
  if (wanted.length + 1 > MAX_VISIT_PROPERTIES) throw new Error(`Up to ${MAX_VISIT_PROPERTIES} properties on one visit`);
  if (wanted.some((id) => !UUID.test(id)) || !e.customerId) throw new Error('Property not found');
  const mine = await withTenant(db, eng.id, (tx) =>
    tx.select({ id: properties.id }).from(properties).where(and(inArray(properties.id, wanted), eq(properties.customerId, e.customerId!))),
  );
  if (mine.length !== wanted.length) throw new Error('Property not found');
  const all = await otherProperties(db, eng, e);
  const byId = new Map(all.map((p) => [p.propertyId, p]));
  // A tick on the job's own address adds nothing: it's already on the visit.
  return wanted.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
}
