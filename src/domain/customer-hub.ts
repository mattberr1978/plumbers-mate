// AP4: small pure rules for the Customers hub, a customer and their property pages.
import type { CustomerKind } from './customer';

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** The letter a customer sits under in the A–Z list ('#' for anything that doesn't start with a letter). */
export function letterOf(name: string): string {
  const l = name.trim().charAt(0).toUpperCase();
  return LETTERS.includes(l) ? l : '#';
}

/** Letters to show in the A–Z bar, with the ones nobody starts with marked empty. '#' only when someone needs it. */
export function letterBar(names: string[]): { letter: string; present: boolean }[] {
  const have = new Set(names.map(letterOf));
  return [...LETTERS, '#'].filter((l) => l !== '#' || have.has('#')).map((letter) => ({ letter, present: have.has(letter) }));
}

/** Smart default: a landlord with exactly one property opens straight on that property (its next due check). */
export function landingPropertyId(kind: CustomerKind, propertyIds: string[]): string | null {
  return kind === 'landlord' && propertyIds.length === 1 ? propertyIds[0] : null;
}

/** The soonest booked job that is today or later (YYYY-MM-DD dates), or null. */
export function nextBooked<J extends { status: string; bookedDate?: string | null }>(jobs: J[], today: string): J | null {
  return jobs
    .filter((j) => j.status === 'booked' && !!j.bookedDate && j.bookedDate >= today)
    .sort((a, b) => a.bookedDate!.localeCompare(b.bookedDate!))[0] ?? null;
}
