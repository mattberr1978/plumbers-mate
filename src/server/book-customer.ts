import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { customers, enquiries, type Booking, type Customer, type Engineer } from '@/db/schema';
import type { AddressParts } from '@/domain/customer';
import type { Clock } from '@/domain/time';
import type { Providers } from '@/providers';
import { bookEnquiry, checkBooking, type BookingInput } from './bookings';
import { CustomerError, UUID, addProperty, customerForEnquiry, customerValues, enquiryPrefill, type CustomerPrefill } from './customers';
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
export async function bookWithCustomer(db: Db, p: Providers, eng: Engineer, enquiryId: string, input: BookingInput, who: BookWho, clock: Clock, opts: { text?: boolean } = {}): Promise<Booking> {
  const e = await getEnquiry(db, eng.id, enquiryId);
  if (!e) throw new Error('Enquiry not found');
  checkBooking(eng, input, clock.now(), e.jobType);

  if (isFeatureOn(eng, 'paperwork') && who.kind !== 'skip') {
    if (who.kind === 'new' && !who.firstName?.trim()) throw new CustomerError('Add their first name, or pick “Don’t save them”');
    // One step, with the job row locked: if Book it is tapped twice, the second tap waits, then sees the
    // customer the first one saved instead of saving them again.
    const created = await withTenant(db, eng.id, async (tx) => {
      const [locked] = await tx.select({ customerId: enquiries.customerId }).from(enquiries).where(eq(enquiries.id, enquiryId)).for('update');
      if (!locked) throw new Error('Enquiry not found');
      if (locked.customerId) return null;
      const [old] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.enquiryId, enquiryId)).limit(1);
      if (old) return null;
      let c: Customer;
      if (who.kind === 'use') {
        const [found] = UUID.test(who.customerId) ? await tx.select().from(customers).where(eq(customers.id, who.customerId)) : [];
        if (!found) throw new CustomerError('Customer not found');
        c = found;
      } else {
        const a = who.address ?? null;
        const values = customerValues({
          firstName: who.firstName, surname: who.surname ?? null, phone: who.phone ?? null,
          billingAddress: a?.line1 || null, billingLine2: a?.line2 || null, billingTown: a?.town || null, billingPostcode: a?.postcode || null,
        });
        [c] = await tx.insert(customers).values({ engineerId: eng.id, ...values, enquiryId }).returning();
      }
      // A new customer's boxes were checked by Gary, so they beat what the reader heard on the call. A saved
      // customer (maybe a landlord) only fills gaps: the job can be at one of their other properties.
      const street = [c.billingAddress, c.billingLine2].filter((s) => s?.trim()).join(', ') || null;
      const typed = who.kind === 'new' && !!street;
      await tx.update(enquiries).set({
        customerId: c.id,
        customerName: c.name,
        address: typed || !e.address?.trim() ? street : e.address,
        postcode: typed || !e.postcode?.trim() ? c.billingPostcode : e.postcode,
        updatedAt: clock.now(),
      }).where(eq(enquiries.id, enquiryId));
      return who.kind === 'new' ? c : null;
    });
    // Their address becomes their first property, as "Add customer" does.
    if (created?.billingAddress) await addProperty(db, eng, created.id, { address: '', sameAsCustomer: true });
  }
  return bookEnquiry(db, p, eng, enquiryId, input, clock, opts);
}
