import { and, eq, gte } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, documents, enquiries, type Booking, type Customer, type Engineer, type Enquiry, type Property } from '@/db/schema';
import type { BookingSlot } from '@/domain/booking';
import { londonDate, type Clock } from '@/domain/time';
import type { AddressParts } from '@/domain/customer';
import { displayName } from '@/domain/customer';
import { urgencyOf } from '@/domain/jobs';
import { contactWay, heardAboutFor, jobKind, slotTimes, type ContactWay, type DayTimes, type JobKind } from '@/domain/new-job';
import { phoneKind, storedPhone } from '@/domain/phone';
import type { Providers } from '@/providers';
import { bookEnquiry, checkBooking } from './bookings';
import { CustomerError, addProperty, createCustomer, getCustomer, listProperties, tidyPostcode } from './customers';
import { enrichEnquiry } from './enquiries';
import { isFeatureOn } from './features';

/**
 * J2 "Add a job yourself". Who: a saved customer (`customerId`) or a new one (`newCustomer` + their `address`).
 * Where: one of their properties (its id), 'same' (their own address) or 'new' (`jobAddress`).
 * When: a day and time to book, or null for "Not booked yet" (it goes in the inbox to sort later).
 */
export interface ManualJobInput {
  customerId?: string | null;
  newCustomer?: { firstName: string; surname?: string | null; phone?: string | null } | null;
  address?: AddressParts | null;
  where: string;
  jobAddress?: AddressParts | null;
  kind: JobKind;
  when: { date: string; slot: BookingSlot; time?: string | null } | null;
  contact: ContactWay | null;
  notes?: string | null;
  /** "Text them a confirmation" – off unless ticked. */
  textThem?: boolean;
}

const trim = (s?: string | null) => s?.trim() || null;
const hasAddress = (a?: AddressParts | null) => !!a?.line1?.trim();

/** Save a job Gary got outside the app: the enquiry (source 'manual') and, if a time was picked, the booking. */
export async function createManualJob(db: Db, p: Providers, eng: Engineer, input: ManualJobInput, clock: Clock): Promise<{ enquiry: Enquiry; booking: Booking | null }> {
  const now = clock.now();
  const customersOn = isFeatureOn(eng, 'paperwork');

  // Check everything first, so a mistake never leaves half a job saved.
  const kind = jobKind(input.kind);
  if (!kind) throw new CustomerError('Pick what the job is');
  const minutes = input.when?.slot === 'exact' ? kind.minutes : null;
  if (input.when) checkBooking(eng, { ...input.when, minutes }, now, kind.jobType);
  const existing = customersOn && input.customerId ? await getCustomer(db, eng.id, input.customerId) : null;
  if (input.customerId && customersOn && !existing) throw new CustomerError('Customer not found');
  const fresh = existing ? null : input.newCustomer;
  if (!existing && !trim(fresh?.firstName)) throw new CustomerError('Add their name');
  if (input.where === 'new' && !hasAddress(input.jobAddress)) throw new CustomerError('Add the job’s house number and street');

  // Who and where.
  let customer: Customer | null = existing;
  let place: AddressParts | null = null;
  let property: Property | null = null;
  if (existing) {
    const props = await listProperties(db, eng.id, existing.id);
    if (input.where === 'new') property = await addProperty(db, eng, existing.id, { address: input.jobAddress!.line1!, line2: input.jobAddress!.line2, town: input.jobAddress!.town, postcode: input.jobAddress!.postcode });
    else if (input.where === 'same') {
      const pc = tidyPostcode(existing.billingPostcode);
      property = props.find((x) => x.address.trim().toLowerCase() === existing.billingAddress?.trim().toLowerCase() && tidyPostcode(x.postcode) === pc) ?? null;
      if (!property && existing.billingAddress?.trim()) property = await addProperty(db, eng, existing.id, { address: '', sameAsCustomer: true });
    } else property = props.find((x) => x.id === input.where) ?? null;
    place = property ? { line1: property.address, line2: property.line2, town: property.town, postcode: property.postcode } : null;
  } else {
    const a = input.address ?? null;
    const job = input.where === 'new' ? input.jobAddress! : a;
    if (customersOn) {
      customer = await createCustomer(db, eng, {
        firstName: fresh!.firstName, surname: fresh!.surname ?? null, phone: fresh!.phone ?? null,
        billingAddress: a?.line1 ?? null, billingLine2: a?.line2 ?? null, billingTown: a?.town ?? null, billingPostcode: a?.postcode ?? null,
      });
      if (hasAddress(job)) {
        property = input.where === 'new'
          ? await addProperty(db, eng, customer.id, { address: job!.line1!, line2: job!.line2, town: job!.town, postcode: job!.postcode })
          : await addProperty(db, eng, customer.id, { address: '', sameAsCustomer: true });
      }
    }
    place = hasAddress(job) ? job : null;
  }

  const name = customer?.name ?? displayName({ kind: 'homeowner', firstName: trim(fresh?.firstName), surname: trim(fresh?.surname), companyName: null });
  const rawPhone = customer ? customer.phone ?? '' : fresh?.phone ?? '';
  const contact = contactWay(input.contact);
  const [row] = await withTenant(db, eng.id, (tx) =>
    tx.insert(enquiries).values({
      engineerId: eng.id,
      source: 'manual',
      jobType: kind.jobType,
      urgency: urgencyOf(kind.jobType),
      customerName: name || null,
      customerPhone: storedPhone(rawPhone),
      phoneKind: phoneKind(rawPhone),
      address: trim([place?.line1, place?.line2].filter((s) => s?.trim()).join(', ')),
      postcode: tidyPostcode(place?.postcode),
      summary: kind.label,
      transcript: trim(input.notes),
      contactVia: contact,
      heardAbout: heardAboutFor(contact),
      customerId: customer?.id ?? null,
      installToken: randomBytes(16).toString('base64url'),
      createdAt: now,
      updatedAt: now,
    }).returning(),
  );
  let enquiry = row;
  try { enquiry = await enrichEnquiry(db, p, eng, row.id); } catch { /* the area and travel time are nice-to-have */ }

  const booking = input.when ? await bookEnquiry(db, p, eng, enquiry.id, { ...input.when, minutes }, clock, { text: !!input.textThem }) : null;
  if (booking) enquiry = { ...enquiry, status: 'booked' };
  return { enquiry, booking };
}

/** Jobs already booked from today on, as times of the day – for the "clashes with …" warning. */
export async function bookedTimes(db: Db, eng: Engineer, clock: Clock): Promise<DayTimes[]> {
  if (!isFeatureOn(eng, 'bookIt')) return [];
  const rows = await withTenant(db, eng.id, (tx) =>
    tx.select({ b: bookings, name: enquiries.customerName, docName: documents.customerName })
      .from(bookings)
      .leftJoin(enquiries, eq(bookings.enquiryId, enquiries.id))
      .leftJoin(documents, eq(bookings.documentId, documents.id))
      .where(and(eq(bookings.status, 'booked'), gte(bookings.bookedDate, londonDate(clock.now())))),
  );
  return rows.map(({ b, name, docName }) => ({
    date: b.bookedDate,
    ...slotTimes(b.slot, b.exactTime, Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60000)),
    name: name ?? docName ?? 'another job',
  }));
}
