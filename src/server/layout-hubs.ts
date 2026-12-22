// N3: the data behind the Customers hub and Paperwork's "Needs finishing" (appLayout flag). Reads only – no new tables.
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, documents, enquiries, properties, type Customer, type Document, type Engineer } from '@/db/schema';
import { gsrFromContent, kindOf, KIND_LABEL } from '@/domain/gsr';
import { gasCheckBadge, recordNextStep } from '@/domain/layout-hubs';
import { londonDate, type Clock } from '@/domain/time';
import { isFeatureOn } from './features';
import { inboxLabel } from './inbox';
import { listRecords, nextDueByProperty, recordLinks } from './certificates';
import { listCustomers, searchCustomers } from './customers';
import { isShortSearch } from '@/domain/customer-search';

/**
 * Who the Customers tab lists: everyone with no search; the most recent few while the search is too short to run
 * (as the old Customers page did); otherwise the matches.
 */
export async function hubCustomers(db: Db, engId: string, q: string | undefined): Promise<{ list: Customer[]; mode: 'all' | 'recent' | 'search' }> {
  if (!q?.trim()) return { list: await listCustomers(db, engId), mode: 'all' };
  return { list: await searchCustomers(db, engId, q), mode: isShortSearch(q) ? 'recent' : 'search' };
}

export interface CustomerRowInfo { properties: number; propertyIds: string[]; badge: 'overdue' | 'due' | null }

/** For each customer in the list: how many properties, and whether a gas check is due or overdue on any of them. */
export async function customerRowInfo(db: Db, eng: Engineer, list: Customer[], clock: Clock): Promise<Map<string, CustomerRowInfo>> {
  const out = new Map<string, CustomerRowInfo>();
  if (!list.length) return out;
  const certs = isFeatureOn(eng, 'certificates');
  const [props, due] = await Promise.all([
    withTenant(db, eng.id, (tx) => tx.select({ id: properties.id, customerId: properties.customerId }).from(properties).where(inArray(properties.customerId, list.map((c) => c.id)))),
    certs ? nextDueByProperty(db, eng.id) : Promise.resolve(new Map<string, string>()),
  ]);
  const today = londonDate(clock.now());
  for (const c of list) {
    const mine = props.filter((p) => p.customerId === c.id);
    out.set(c.id, { properties: mine.length, propertyIds: mine.map((p) => p.id), badge: certs ? gasCheckBadge(mine.map((p) => due.get(p.id)), today) : null });
  }
  return out;
}

const contentCustomer = (d: Document) => {
  const id = (d.content as { customerId?: unknown }).customerId;
  return typeof id === 'string' ? id : null;
};

export interface CustomerJob { id: string; label: string; createdAt: Date; status: string; /** AP4: the day it's booked for (YYYY-MM-DD), when it is. */ bookedDate: string | null }

/**
 * A customer's history: their jobs (added for them, saved from, or rung in from their number), their paperwork
 * (records and invoices started for them, newest first) and the date of the last record at each property.
 */
export async function customerHistory(db: Db, engId: string, c: Customer): Promise<{ jobs: CustomerJob[]; docs: Document[]; lastRecord: Map<string, string> }> {
  const match = [eq(enquiries.customerId, c.id), c.enquiryId ? eq(enquiries.id, c.enquiryId) : undefined, c.phone ? eq(enquiries.customerPhone, c.phone) : undefined].filter((x) => x !== undefined);
  const [rows, docs, booked] = await withTenant(db, engId, (tx) => Promise.all([
    tx.select().from(enquiries).where(or(...match)).orderBy(desc(enquiries.createdAt)),
    tx.select().from(documents).where(and(inArray(documents.type, ['gas_safety_record', 'service_record', 'invoice']))).orderBy(desc(documents.createdAt)),
    tx.select({ enquiryId: bookings.enquiryId, bookedDate: bookings.bookedDate }).from(bookings).where(eq(bookings.status, 'booked')),
  ]));
  const bookedOn = new Map(booked.filter((b) => b.enquiryId).map((b) => [b.enquiryId!, b.bookedDate]));
  const mine = docs.filter((d) => contentCustomer(d) === c.id && d.status !== 'void');
  const lastRecord = new Map<string, string>();
  for (const d of mine) {
    const r = d.type === 'invoice' ? null : gsrFromContent(d.content);
    const { propertyId } = recordLinks(d);
    if (!r || !propertyId || d.status === 'draft') continue;
    if (!lastRecord.has(propertyId) || r.checkDate > lastRecord.get(propertyId)!) lastRecord.set(propertyId, r.checkDate);
  }
  return {
    jobs: rows.map((e) => ({ id: e.id, label: inboxLabel(e.jobType, e.source), createdAt: e.createdAt, status: e.status, bookedDate: bookedOn.get(e.id) ?? null })),
    docs: mine,
    lastRecord,
  };
}

export interface Unfinished { id: string; number: string; who: string; what: string; missing: string; href: string }

/** Draft gas safety and service records, each with the first thing still missing and a link straight to that step. */
export async function unfinishedRecords(db: Db, eng: Engineer): Promise<Unfinished[]> {
  if (!isFeatureOn(eng, 'certificates')) return [];
  return (await listRecords(db, eng.id)).flatMap((d) => {
    const r = d.status === 'draft' ? gsrFromContent(d.content) : null;
    if (!r) return [];
    const step = recordNextStep(r);
    return [{ id: d.id, number: d.number, who: r.landlordName.trim() || d.customerName || 'No name yet', what: KIND_LABEL[kindOf(r)], missing: step.label, href: `/inbox/certificates/${d.id}${step.path}` }];
  });
}
