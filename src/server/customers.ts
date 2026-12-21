import { and, asc, desc, eq, exists, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { customers, enquiries, properties, type Customer, type Engineer, type Property } from '@/db/schema';
import { normalisePhone } from '@/domain/phone';
import { displayName, formatAddress, formatPhone, isCustomerKind, splitName, usesCompanyName, type CustomerKind } from '@/domain/customer';
import { RECENT_COUNT, isShortSearch, phoneDigits, searchWords, squash } from '@/domain/customer-search';
import { isFeatureOn } from './features';

export class CustomerError extends Error {}

export interface NewCustomer {
  /** Who they are. Missing = homeowner. */
  kind?: CustomerKind;
  /** Older callers pass one name: it is split into first name and surname. */
  name?: string;
  firstName?: string | null; surname?: string | null; companyName?: string | null; landlordName?: string | null;
  phone?: string | null; email?: string | null;
  /** Address for the bill: billingAddress is line 1 (house number and street). */
  billingAddress?: string | null; billingLine2?: string | null; billingTown?: string | null; billingPostcode?: string | null;
  enquiryId?: string | null;
}
export interface NewProperty {
  /** Line 1: house number and street. */
  address: string; line2?: string | null; town?: string | null; postcode?: string | null;
  tenantName?: string | null; tenantPhone?: string | null; rented?: boolean;
  /** "Same as their address": copy the customer's address boxes over (a real copy, not a link). */
  sameAsCustomer?: boolean;
}

export const UUID = /^[0-9a-f-]{36}$/i;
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

/** The columns for a customer, checked: people need a first name, agents and contractors a company name. */
export function customerValues(input: NewCustomer) {
  const kind: CustomerKind = isCustomerKind(input.kind) ? input.kind : 'homeowner';
  const split = input.firstName === undefined && input.companyName === undefined ? splitName(input.name) : null;
  const firstName = blank(split ? split.firstName : input.firstName);
  const surname = blank(split ? split.surname : input.surname);
  const companyName = usesCompanyName(kind) ? blank(input.companyName) : null;
  const name = displayName({ kind, firstName, surname, companyName });
  if (usesCompanyName(kind) ? !name : !firstName) throw new CustomerError(usesCompanyName(kind) ? 'Add the company name' : 'Add their first name');
  return {
    kind, name, firstName, surname, companyName, landlordName: kind === 'agent' ? blank(input.landlordName) : null,
    phone: phone(input.phone), email: blank(input.email),
    billingAddress: blank(input.billingAddress), billingLine2: blank(input.billingLine2), billingTown: blank(input.billingTown), billingPostcode: tidyPostcode(input.billingPostcode),
  };
}

/**
 * Save a new customer. With `property`, their first property is saved in the same step (for a homeowner that is
 * usually "same as their address"). A same-as property is skipped if they have no address yet.
 */
export async function createCustomer(db: Db, eng: Engineer, input: NewCustomer, opts: { property?: NewProperty } = {}): Promise<Customer> {
  mustBeOn(eng);
  const values = customerValues(input);
  const p = opts.property;
  if (p && !p.sameAsCustomer && !p.address.trim() && (p.line2?.trim() || p.town?.trim() || p.postcode?.trim() || p.tenantName?.trim() || p.tenantPhone?.trim())) {
    throw new CustomerError('Add the property’s house number and street');
  }
  const row = await withTenant(db, eng.id, async (tx) => {
    const [r] = await tx.insert(customers).values({ engineerId: eng.id, ...values, enquiryId: input.enquiryId ?? null }).returning();
    return r;
  });
  if (p && (p.sameAsCustomer ? row.billingAddress : p.address.trim())) await addProperty(db, eng, row.id, p);
  return row;
}

/** Change a customer's details. Documents already made keep the details they were made with. */
export async function updateCustomer(db: Db, eng: Engineer, id: string, input: NewCustomer): Promise<Customer> {
  mustBeOn(eng);
  const values = customerValues(input);
  if (!UUID.test(id)) throw new CustomerError('Customer not found');
  const [row] = await withTenant(db, eng.id, (tx) => tx.update(customers).set(values).where(eq(customers.id, id)).returning());
  if (!row) throw new CustomerError('Customer not found');
  return row;
}

async function propertyValues(db: Db, engId: string, customerId: string, input: NewProperty) {
  let parts = { address: input.address.trim(), line2: blank(input.line2), town: blank(input.town), postcode: tidyPostcode(input.postcode) };
  if (input.sameAsCustomer) {
    const c = await getCustomer(db, engId, customerId);
    if (!c) throw new CustomerError('Customer not found');
    parts = { address: c.billingAddress?.trim() ?? '', line2: c.billingLine2, town: c.billingTown, postcode: c.billingPostcode };
    if (!parts.address) throw new CustomerError('Add their address first, or untick “Same as their address”');
  }
  if (!parts.address) throw new CustomerError('Add the property’s house number and street');
  return { ...parts, tenantName: blank(input.tenantName), tenantPhone: phone(input.tenantPhone), rented: !!input.rented };
}

export async function addProperty(db: Db, eng: Engineer, customerId: string, input: NewProperty): Promise<Property> {
  mustBeOn(eng);
  if (!UUID.test(customerId)) throw new CustomerError('Customer not found');
  const values = await propertyValues(db, eng.id, customerId, input);
  return withTenant(db, eng.id, async (tx) => {
    const [c] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId));
    if (!c) throw new CustomerError('Customer not found');
    const [row] = await tx.insert(properties).values({ engineerId: eng.id, customerId, ...values }).returning();
    return row;
  });
}

export async function updateProperty(db: Db, eng: Engineer, customerId: string, propertyId: string, input: NewProperty): Promise<Property> {
  mustBeOn(eng);
  if (!UUID.test(customerId) || !UUID.test(propertyId)) throw new CustomerError('Property not found');
  const values = await propertyValues(db, eng.id, customerId, input);
  const [row] = await withTenant(db, eng.id, (tx) => tx.update(properties).set(values).where(and(eq(properties.id, propertyId), eq(properties.customerId, customerId))).returning());
  if (!row) throw new CustomerError('Property not found');
  return row;
}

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

const SEARCH_LIMIT = 50;
const likeOf = (s: string) => `%${s.replace(/[%_\\]/g, '\\$&')}%`;
const digitsOf = (col: AnyPgColumn): SQL => sql`regexp_replace(coalesce(${col}, ''), '\\D', '', 'g')`;

/**
 * "Find a customer fast": matches name, phone (any format), postcode (with or without the space), street and town,
 * on the customer and on any of their properties. Every word must match something. Under 3 characters there is no
 * search: the 10 most recent customers come back instead. Done in the database so 2,000 customers is no trouble.
 */
export async function searchCustomers(db: Db, engId: string, search?: string): Promise<Customer[]> {
  const q = search?.trim() ?? '';
  return withTenant(db, engId, async (tx) => {
    if (isShortSearch(q)) return tx.select().from(customers).orderBy(desc(customers.createdAt), asc(customers.name)).limit(RECENT_COUNT);
    const fromProps = (cond: SQL) => exists(tx.select({ one: sql`1` }).from(properties).where(and(eq(properties.customerId, customers.id), cond)));
    const wordMatch = (w: string): SQL => {
      const like = likeOf(w);
      const d = phoneDigits(w);
      const textCols = [customers.name, customers.email, customers.billingAddress, customers.billingLine2, customers.billingTown, customers.billingPostcode];
      const propCols = [properties.address, properties.line2, properties.town, properties.postcode, properties.tenantName];
      const own = [...textCols.map((c) => ilike(c, like)), ilike(noSpace(customers.billingPostcode), likeOf(squash(w)))];
      const theirs = [...propCols.map((c) => ilike(c, like)), ilike(noSpace(properties.postcode), likeOf(squash(w)))];
      if (d) { own.push(sql`${digitsOf(customers.phone)} like ${likeOf(d)}`); theirs.push(sql`${digitsOf(properties.tenantPhone)} like ${likeOf(d)}`); }
      return or(...own, fromProps(or(...theirs)!))!;
    };
    const noSpace = (col: AnyPgColumn): SQL => sql`replace(${col}, ' ', '')`;
    const whole: SQL[] = [
      ilike(noSpace(customers.billingPostcode), likeOf(squash(q))),
      fromProps(ilike(noSpace(properties.postcode), likeOf(squash(q)))),
    ];
    const d = phoneDigits(q);
    if (d) whole.push(sql`${digitsOf(customers.phone)} like ${likeOf(d)}`, fromProps(sql`${digitsOf(properties.tenantPhone)} like ${likeOf(d)}`));
    const words = searchWords(q);
    const all = words.length ? and(...words.map(wordMatch)) : undefined;
    return tx.select().from(customers).where(or(all, ...whole)).orderBy(asc(customers.name)).limit(SEARCH_LIMIT);
  });
}

export async function getProperty(db: Db, engId: string, customerId: string, propertyId: string): Promise<Property | null> {
  return (await listProperties(db, engId, customerId)).find((p) => p.id === propertyId) ?? null;
}

/** The address boxes of a property or a customer's bill, as one line. */
export const propertyAddress = (p: Pick<Property, 'address' | 'line2' | 'town' | 'postcode'>) => formatAddress({ line1: p.address, line2: p.line2, town: p.town, postcode: p.postcode });
export const billingAddress = (c: Pick<Customer, 'billingAddress' | 'billingLine2' | 'billingTown' | 'billingPostcode'>) => formatAddress({ line1: c.billingAddress, line2: c.billingLine2, town: c.billingTown, postcode: c.billingPostcode });

/** "Who's it for?": customers matching the search (all if none), each with their properties. */
export async function pickList(db: Db, engId: string, search?: string): Promise<{ customer: Customer; properties: Property[] }[]> {
  const list = await searchCustomers(db, engId, search);
  if (!list.length) return [];
  const props = await withTenant(db, engId, (tx) => tx.select().from(properties).where(inArray(properties.customerId, list.map((c) => c.id))).orderBy(asc(properties.createdAt)));
  return list.map((customer) => ({ customer, properties: props.filter((p) => p.customerId === customer.id) }));
}

/**
 * Everyone, A–Z, one line each – for picking who a job is for when nothing has been typed yet. Capped at `limit`
 * (Assumed 300: a one-man band rarely has more; the search box finds anyone past that).
 */
export async function allCustomersAz(db: Db, engId: string, limit = 300): Promise<{ customers: { customer: Customer; place: string | null }[]; more: boolean }> {
  const list = await withTenant(db, engId, (tx) => tx.select().from(customers).orderBy(asc(customers.name)).limit(limit + 1));
  const shown = list.slice(0, limit);
  if (!shown.length) return { customers: [], more: false };
  const props = await withTenant(db, engId, (tx) => tx.select().from(properties).where(inArray(properties.customerId, shown.map((c) => c.id))).orderBy(asc(properties.createdAt)));
  return {
    customers: shown.map((customer) => {
      const mine = props.filter((x) => x.customerId === customer.id);
      return { customer, place: mine[0] ? propertyAddress(mine[0]) + (mine.length > 1 ? ` +${mine.length - 1}` : '') : (customer.billingPostcode || null) };
    }),
    more: list.length > limit,
  };
}

/**
 * The customers used most recently, newest first (Assumed: "used" = added, or a job/enquiry linked to them last
 * changed). Used by "Add a job" to put the likely people above the A–Z list.
 */
export async function recentCustomerIds(db: Db, engId: string, limit = 8): Promise<string[]> {
  const rows = await withTenant(db, engId, async (tx) => {
    const cs = await tx.select({ id: customers.id, at: customers.createdAt }).from(customers);
    const es = await tx.select({ id: enquiries.customerId, at: enquiries.updatedAt }).from(enquiries).where(sql`${enquiries.customerId} is not null`);
    const last = new Map<string, number>(cs.map((c) => [c.id, c.at.getTime()]));
    for (const e of es) if (e.id && e.at.getTime() > (last.get(e.id) ?? 0)) last.set(e.id, e.at.getTime());
    return [...last.entries()];
  });
  return rows.sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
}

/** The customer already saved from this enquiry, if there is one. */
export async function customerForEnquiry(db: Db, engId: string, enquiryId: string): Promise<Customer | null> {
  if (!UUID.test(enquiryId)) return null;
  return withTenant(db, engId, async (tx) => {
    // J2: a job Gary added himself points straight at its customer.
    const [e] = await tx.select({ customerId: enquiries.customerId }).from(enquiries).where(eq(enquiries.id, enquiryId));
    const [row] = await tx.select().from(customers).where(e?.customerId ? eq(customers.id, e.customerId) : eq(customers.enquiryId, enquiryId));
    return row ?? null;
  });
}

export interface CustomerPrefill { enquiryId: string; firstName: string; surname: string; phone: string; line1: string; town: string; postcode: string }

/**
 * "Save as customer" opens the Add customer form filled in from the enquiry – nothing is saved until Gary taps Save.
 * The name heard on the call is split into first name and surname; the town is the area the postcode is in.
 */
export async function enquiryPrefill(db: Db, engId: string, enquiryId: string): Promise<CustomerPrefill | null> {
  if (!UUID.test(enquiryId)) return null;
  const [e] = await withTenant(db, engId, (tx) => tx.select().from(enquiries).where(eq(enquiries.id, enquiryId)));
  if (!e) return null;
  const { firstName, surname } = splitName(e.customerName);
  return { enquiryId: e.id, firstName, surname, phone: formatPhone(e.customerPhone), line1: e.address?.trim() ?? '', town: e.areaName?.trim() ?? '', postcode: e.postcode ?? '' };
}
