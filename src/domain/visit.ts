/**
 * C7: several properties, one visit (landlords). A booking can hold the job's own address plus up to nine more
 * of the same landlord's properties – e.g. four flats on one street – with one confirmation text listing them all.
 */
import { defaultMinutes } from './booking';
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
