import { asc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { customers, enquiries, properties, type Customer, type Engineer, type Property } from '@/db/schema';
import { normalisePhone } from '@/domain/phone';
import { isFeatureOn } from './features';

export class CustomerError extends Error {}

export interface NewCustomer { name: string; phone?: string | null; email?: string | null; billingAddress?: string | null; billingPostcode?: string | null; enquiryId?: string | null }
export interface NewProperty { address: string; postcode?: string | null; tenantName?: string | null; tenantPhone?: string | null; rented?: boolean }

const blank = (s?: string | null) => s?.trim() || null;
const phone = (s?: string | null) => { const t = blank(s); return t ? normalisePhone(t) ?? t.replace(/[\s\-().]/g, '') : null; };
/** "se129xx" and "SE12  9XX" both become "SE12 9XX". */
export function tidyPostcode(s?: string | null): string | null {
  const t = blank(s)?.toUpperCase().replace(/\s+/g, '');
  if (!t) return null;
  return /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(t) ? `${t.slice(0, -3)} ${t.slice(-3)}` : blank(s)!.toUpperCase();
}

function mustBeOn(eng: Engineer) {
  if (!isFeatureOn(eng, 'paperwork')) throw new CustomerError('Customers are switched off');
}

export async function createCustomer(db: Db, eng: Engineer, input: NewCustomer): Promise<Customer> {
  mustBeOn(eng);
  const name = input.name.trim();
  if (!name) throw new CustomerError('Add the customer’s name');
  return withTenant(db, eng.id, async (tx) => {
    const [row] = await tx.insert(customers).values({
      engineerId: eng.id, name, phone: phone(input.phone), email: blank(input.email),
      billingAddress: blank(input.billingAddress), billingPostcode: tidyPostcode(input.billingPostcode), enquiryId: input.enquiryId ?? null,
    }).returning();
    return row;
  });
}

export async function addProperty(db: Db, eng: Engineer, customerId: string, input: NewProperty): Promise<Property> {
  mustBeOn(eng);
  const address = input.address.trim();
  if (!address) throw new CustomerError('Add the property’s address');
  return withTenant(db, eng.id, async (tx) => {
    const [c] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId));
    if (!c) throw new CustomerError('Customer not found');
    const [row] = await tx.insert(properties).values({
      engineerId: eng.id, customerId, address, postcode: tidyPostcode(input.postcode),
      tenantName: blank(input.tenantName), tenantPhone: phone(input.tenantPhone), rented: !!input.rented,
    }).returning();
    return row;
  });
}

const UUID = /^[0-9a-f-]{36}$/i;

export async function getCustomer(db: Db, engId: string, id: string): Promise<Customer | null> {
  if (!UUID.test(id)) return null;
  const [row] = await withTenant(db, engId, (tx) => tx.select().from(customers).where(eq(customers.id, id)));
  return row ?? null;
}

export async function listProperties(db: Db, engId: string, customerId: string): Promise<Property[]> {
  if (!UUID.test(customerId)) return [];
  return withTenant(db, engId, (tx) => tx.select().from(properties).where(eq(properties.customerId, customerId)).orderBy(asc(properties.createdAt)));
}

/** All customers by name, or just those whose name, postcode or property address/postcode match the search. */
export async function listCustomers(db: Db, engId: string, search?: string): Promise<Customer[]> {
  const q = search?.trim();
  return withTenant(db, engId, async (tx) => {
    if (!q) return tx.select().from(customers).orderBy(asc(customers.name));
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    const squashed = `%${q.replace(/[\s%_\\]/g, '')}%`;
    const noSpace = (col: AnyPgColumn): SQL => sql`replace(${col}, ' ', '')`;
    const viaProps = await tx.select({ id: properties.customerId }).from(properties)
      .where(or(ilike(properties.address, like), ilike(noSpace(properties.postcode), squashed)));
    const ids = viaProps.map((p) => p.id);
    return tx.select().from(customers)
      .where(or(ilike(customers.name, like), ilike(noSpace(customers.billingPostcode), squashed), ids.length ? inArray(customers.id, ids) : undefined))
      .orderBy(asc(customers.name));
  });
}

/** Save the person behind an enquiry as a customer (once): name, phone, address and postcode are copied across. */
export async function customerFromEnquiry(db: Db, eng: Engineer, enquiryId: string): Promise<Customer> {
  mustBeOn(eng);
  if (!UUID.test(enquiryId)) throw new CustomerError('Enquiry not found');
  const existing = await withTenant(db, eng.id, (tx) => tx.select().from(customers).where(eq(customers.enquiryId, enquiryId)));
  if (existing[0]) return existing[0];
  const [e] = await withTenant(db, eng.id, (tx) => tx.select().from(enquiries).where(eq(enquiries.id, enquiryId)));
  if (!e) throw new CustomerError('Enquiry not found');
  const c = await createCustomer(db, eng, {
    name: e.customerName?.trim() || e.customerPhone || 'Unnamed customer',
    phone: e.customerPhone, billingAddress: e.address, billingPostcode: e.postcode, enquiryId: e.id,
  });
  await addProperty(db, eng, c.id, { address: e.address?.trim() || e.postcode || 'Address to add', postcode: e.postcode });
  return c;
}
