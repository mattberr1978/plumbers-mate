/**
 * C7: several properties, one visit (landlords). A booking can hold the job's own address plus up to nine more
 * of the same landlord's properties – e.g. four flats on one street – with one confirmation text listing them all.
 */
import { SLOT_HOURS, defaultMinutes, type BookingSlot } from './booking';
import type { JobType } from './types';

/** The job's own address counts as one. */
export const MAX_VISIT_PROPERTIES = 10;

/** Assumed until Gary says otherwise: a landlord gas check takes 45 minutes a property when several are done together. */
export const CERT_MINUTES_EACH = 45;

/** One extra property on a visit, copied from the landlord's saved property when booked. */
export interface VisitProperty { propertyId: string; address: string; postcode: string | null }

export function perPropertyMinutes(j: JobType | null | undefined): number {
  return j === 'service_cert' ? CERT_MINUTES_EACH : defaultMinutes(j);
}

/** How long a visit to `count` properties takes; null for one property (the job keeps its usual length). */
export function visitMinutes(j: JobType | null | undefined, count: number): number | null {
  return count > 1 ? perPropertyMinutes(j) * count : null;
}

/** "4 properties" for the job list; nothing for a single property. */
export function propertiesWord(count: number): string | null {
  return count > 1 ? `${count} properties` : null;
}

/** "Flat 1, 4 Elm Road, SE12 8AA; Flat 2, 4 Elm Road, SE12 8AA" – for the confirmation text. */
export function visitList(places: { address: string; postcode: string | null }[]): string {
  return places.map((p) => [p.address.trim(), p.postcode?.trim()].filter(Boolean).join(', ')).join('; ');
}

const QUARTERS = ['', '¼', '½', '¾'];

/** "about 45 min", "about 1 hour", "about 2¼ hours" (to the nearest quarter hour). */
export function visitLength(minutes: number): string {
  if (minutes < 60) return `about ${minutes} min`;
  const q = Math.round(minutes / 15);
  const whole = Math.floor(q / 4);
  return `about ${whole}${QUARTERS[q % 4]} hour${q === 4 ? '' : 's'}`;
}

const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** The message to show when a named slot (Morning, All day…) is too short for the whole visit; null when it fits or it's a start time. */
export function slotTooShort(slot: BookingSlot, minutes: number | null | undefined): string | null {
  if (slot === 'exact' || !minutes) return null;
  const h = SLOT_HOURS[slot];
  if (minutes <= mins(h.to) - mins(h.from)) return null;
  const words = `That’s ${visitLength(minutes)}`;
  return slot === 'allday' ? `${words} – more than a day. Pick a start time or take a property off` : `${words} – pick All day or a start time`;
}
