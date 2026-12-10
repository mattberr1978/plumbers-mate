import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { customers, enquiries, type Booking, type Customer, type Engineer } from '@/db/schema';
import type { AddressParts } from '@/domain/customer';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { bookEnquiry, checkBooking, type BookingInput } from './bookings';
import { CustomerError, createCustomer, customerForEnquiry, enquiryPrefill, getCustomer, type CustomerPrefill } from './customers';
import { getEnquiry } from './enquiries';
import { isFeatureOn } from './features';

/**
 * Who the booking is for (B5: Book it saves the customer too).
 * `use` = a saved customer with the caller's number · `new` = save them now · `skip` = just book, don't save.
 */
export type BookWho =
  | { kind: 'use'; customerId: string }
  | { kind: 'new'; firstName: string; surname?: string | null; phone?: string | null; address?: AddressParts | null }
  | { kind: 'skip' };

export interface BookingWho {
  /** Already saved for this job: nothing to ask. */
  saved: Customer | null;
  /** A saved customer with the same phone number, offered first. */
  match: Customer | null;
  /** The new-customer boxes, filled in from the call. */
  prefill: CustomerPrefill | null;
}

/** What the Who? part of Book it shows. Empty when customers are switched off. */
export async function bookingWho(db: Db, eng: Engineer, enquiryId: string): Promise<BookingWho> {
  const none = { saved: null, match: null, prefill: null };
  if (!isFeatureOn(eng, 'paperwork')) return none;
  const saved = await customerForEnquiry(db, eng.id, enquiryId);
  if (saved) return { ...none, saved };
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) return none;
  const [match] = e.customerPhone && e.phoneKind !== 'withheld'
    ? await withTenant(db, eng.id, (tx) => tx.select().from(customers).where(and(eq(customers.engineerId, eng.id), eq(customers.phone, e.customerPhone!))).orderBy(desc(customers.createdAt)).limit(1))
    : [];
  return { saved: null, match: match ?? null, prefill: await enquiryPrefill(db, eng.id, enquiryId) };
}

/**
 * Book it, saving or linking the customer in the same step. Everything is checked before anything is saved,
 * so a bad date never leaves a half-saved customer behind. The job takes the saved customer's name, and
 * their address where Gary typed one (new) or the call didn't give one (use).
 */
export async function bookWithCustomer(db: Db, p: Providers, eng: Engineer, enquiryId: string, input: BookingInput, who: BookWho, clock: Clock): Promise<Booking> {
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) throw new Error('Enquiry not found');
  checkBooking(eng, input, clock.now(), e.jobType);

  const customersOn = isFeatureOn(eng, 'paperwork');
  const already = customersOn ? await customerForEnquiry(db, eng.id, enquiryId) : null;
  if (customersOn && !already && who.kind !== 'skip') {
    let c: Customer;
    if (who.kind === 'use') {
      const found = await getCustomer(db, eng.id, who.customerId);
      if (!found) throw new CustomerError('Customer not found');
      c = found;
    } else {
      if (!who.firstName?.trim()) throw new CustomerError('Add their first name, or pick “Don’t save them”');
      const a = who.address ?? null;
      c = await createCustomer(db, eng, {
        firstName: who.firstName, surname: who.surname ?? null, phone: who.phone ?? null, enquiryId,
        billingAddress: a?.line1 || null, billingLine2: a?.line2 || null, billingTown: a?.town || null, billingPostcode: a?.postcode || null,
      }, { property: { address: '', sameAsCustomer: true } });
    }
    // A new customer's boxes were checked by Gary, so they beat what the reader heard on the call. A saved
    // customer (maybe a landlord) only fills gaps: the job can be at one of their other properties.
    const street = [c.billingAddress, c.billingLine2].filter((s) => s?.trim()).join(', ') || null;
    const typed = who.kind === 'new' && !!street;
    await withTenant(db, eng.id, (tx) => tx.update(enquiries).set({
      customerId: c.id,
      customerName: c.name,
      address: typed || !e.address?.trim() ? street : e.address,
      postcode: typed || !e.postcode?.trim() ? c.billingPostcode : e.postcode,
      updatedAt: clock.now(),
    }).where(eq(enquiries.id, enquiryId)));
  }
  return bookEnquiry(db, p, eng, enquiryId, input, clock);
}
