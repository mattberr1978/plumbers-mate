/**
 * N4: a visit – one booked or pencilled-in service or gas safety check from last year's record. What Gary needs at
 * the door: who, where, when, where it's up to with the customer, last year's record, and the next step.
 */
import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { bookings, certReminders, documents, type Booking, type Document, type Engineer } from '@/db/schema';
import { gsrFromContent, dueDate, type GasSafetyRecord } from '@/domain/gsr';
import { slotWord } from '@/domain/booking';
import { isFeatureOn } from './features';

export type VisitState = 'pencilled' | 'offered' | 'choosing' | 'unanswered' | 'booked';

export interface Visit {
  booking: Booking;
  record: Document;
  content: GasSafetyRecord | null;
  kind: 'Gas safety check' | 'Boiler service';
  address: string;
  when: string;
  state: VisitState;
  /** The last day it can move to (a landlord's 12-month date). */
  dueBy: string | null;
  customerId: string | null;
  propertyId: string | null;
}

const UUID = /^[0-9a-f-]{36}$/i;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function getVisit(db: Db, eng: Engineer, bookingId: string): Promise<Visit | null> {
  if (!UUID.test(bookingId) || !isFeatureOn(eng, 'bookIt')) return null;
  return withTenant(db, eng.id, async (tx) => {
    const [row] = await tx.select({ b: bookings, d: documents }).from(bookings).innerJoin(documents, eq(bookings.documentId, documents.id)).where(eq(bookings.id, bookingId));
    if (!row || row.b.status === 'cancelled') return null;
    const [rem] = await tx.select().from(certReminders).where(and(eq(certReminders.documentId, row.d.id))).orderBy(desc(certReminders.sentAt)).limit(1);
    const content = gsrFromContent(row.d.content);
    const links = row.d.content as { customerId?: string; propertyId?: string };
    const state: VisitState = row.b.status === 'booked' ? 'booked'
      : rem && (['offered', 'choosing', 'unanswered'] as string[]).includes(rem.status) ? (rem.status as VisitState) : 'pencilled';
    return {
      booking: row.b, record: row.d, content,
      kind: row.d.type === 'gas_safety_record' ? 'Gas safety check' : 'Boiler service',
      address: (content?.propertyAddress || row.d.propertyAddress || '').trim(),
      when: cap(slotWord(row.b.slot, row.b.exactTime)),
      state, dueBy: content ? dueDate(content) : null,
      customerId: links.customerId ?? null, propertyId: links.propertyId ?? null,
    };
  });
}
