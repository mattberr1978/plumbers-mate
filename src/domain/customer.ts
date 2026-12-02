/**
 * Customers as the trade sees them: who they are (homeowner, landlord, letting agent, contractor), their name in
 * proper boxes, and addresses in the same four boxes everywhere. Pure rules – no database.
 */
import { normalisePhone } from './phone';

export type CustomerKind = 'homeowner' | 'landlord' | 'agent' | 'contractor';

/** [kind, button label, one-line hint] in the order Gary sees them. */
export const CUSTOMER_KINDS: [CustomerKind, string, string][] = [
  ['homeowner', 'Homeowner', 'Their home is the property'],
  ['landlord', 'Landlord', 'Owns places that are rented out'],
  ['agent', 'Letting agent', 'Looks after rentals for landlords'],
  ['contractor', 'Contractor', 'Sends you work – bills go to them'],
];
export const KIND_NAMES: Record<CustomerKind, string> = { homeowner: 'Homeowner', landlord: 'Landlord', agent: 'Letting agent', contractor: 'Contractor' };
export const isCustomerKind = (v: unknown): v is CustomerKind => typeof v === 'string' && v in KIND_NAMES;

/** Agents and contractors are businesses: they get a company name instead of first name and surname. */
export const usesCompanyName = (k: CustomerKind) => k === 'agent' || k === 'contractor';

/** "Mary Ann Smith" → first name "Mary Ann", surname "Smith". The last word is the surname; Gary can change it. */
export function splitName(full: string | null | undefined): { firstName: string; surname: string } {
  const words = (full ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { firstName: words[0] ?? '', surname: '' };
  return { firstName: words.slice(0, -1).join(' '), surname: words[words.length - 1] };
}

export interface NameParts { kind: CustomerKind; firstName?: string | null; surname?: string | null; companyName?: string | null }

/** The one name shown in lists and printed on documents. */
export function displayName(n: NameParts): string {
  const person = [n.firstName, n.surname].map((s) => s?.trim()).filter(Boolean).join(' ');
  const company = n.companyName?.trim() ?? '';
  return usesCompanyName(n.kind) ? company || person : person;
}

export interface AddressParts { line1?: string | null; line2?: string | null; town?: string | null; postcode?: string | null }

/** Printed in this order everywhere: house number and street, line 2, town, postcode. */
export function formatAddress(a: AddressParts): string {
  return [a.line1, a.line2, a.town, a.postcode].map((s) => s?.trim()).filter(Boolean).join(', ');
}

/** The four boxes from a form, e.g. prefix "prop_" reads prop_line1, prop_line2, prop_town, prop_postcode. */
export function addressParts(f: FormData, prefix = ''): Required<{ [K in keyof AddressParts]: string }> {
  const s = (k: string) => { const v = f.get(prefix + k); return typeof v === 'string' ? v.trim() : ''; };
  return { line1: s('line1'), line2: s('line2'), town: s('town'), postcode: s('postcode') };
}

/** UK numbers as people write them: 07700 900321, 020 7946 0000, 0113 496 0000, 01632 960000. Others unchanged. */
export function formatPhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const e164 = normalisePhone(raw);
  if (!e164) return raw;
  const n = `0${e164.slice(3)}`;
  if (n.length !== 11) return n;
  if (/^02/.test(n)) return `${n.slice(0, 3)} ${n.slice(3, 7)} ${n.slice(7)}`;
  if (/^01\d1|^011/.test(n) || /^0[389]/.test(n)) return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`;
  return `${n.slice(0, 5)} ${n.slice(5)}`;
}

export const telHref = (raw: string) => `tel:${normalisePhone(raw) ?? raw.replace(/[^\d+]/g, '')}`;
