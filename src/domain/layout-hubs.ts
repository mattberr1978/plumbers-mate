// N3: pure rules for the Jobs, Customers and Paperwork tabs with the new layout (appLayout flag).
import { applianceProblems, blankService, hasInk, kindOf, serviceProblems, type GasSafetyRecord } from './gsr';
import type { CustomerKind } from './customer';

// ---- Jobs: today first ----

export interface DayLike { date: string; later: boolean }

/** Splits booked days into Today, the rest of this week, and after this week. */
export function splitJobDays<D extends DayLike>(days: D[], today: string): { today: D | null; week: D[]; later: D[] } {
  return {
    today: days.find((d) => d.date === today) ?? null,
    week: days.filter((d) => d.date !== today && !d.later),
    later: days.filter((d) => d.date !== today && d.later),
  };
}

// ---- Customers: the hub ----

/** Assumed: a gas check is "due" from 2 months before its date – the same window as Due soon on Jobs and Paperwork. */
export const DUE_SOON_DAYS = 60;

const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

/** The badge for a customer from their properties' next due dates: overdue beats due; nothing if all are further off. */
export function gasCheckBadge(dueDates: (string | null | undefined)[], today: string): 'overdue' | 'due' | null {
  const days = dueDates.filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d)).map((d) => dayNumber(d) - dayNumber(today));
  if (days.some((n) => n < 0)) return 'overdue';
  if (days.some((n) => n <= DUE_SOON_DAYS)) return 'due';
  return null;
}

export type CustomerGroupKey = 'landlords' | 'homeowners';

/** Landlords, letting agents and contractors (the people who send repeat work) first, then homeowners. Empty groups are dropped. */
export function groupCustomers<C extends { kind: CustomerKind }>(list: C[]): { key: CustomerGroupKey; title: string; items: C[] }[] {
  const groups: { key: CustomerGroupKey; title: string; items: C[] }[] = [
    { key: 'landlords', title: 'Landlords and agents', items: list.filter((c) => c.kind !== 'homeowner') },
    { key: 'homeowners', title: 'Homeowners', items: list.filter((c) => c.kind === 'homeowner') },
  ];
  return groups.filter((g) => g.items.length > 0);
}

// ---- Paperwork: what's left to finish on a record ----

/**
 * The first thing still missing on an unfinished gas safety / service record, as Gary would say it, and the step page
 * that fixes it (a path under /inbox/certificates/[id]; empty for the record's own page when it's ready to send).
 */
export function recordNextStep(r: GasSafetyRecord): { label: string; path: string } {
  const kind = kindOf(r);
  const service = kind === 'service';
  if (!r.landlordName.trim() || !r.propertyAddress.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(r.checkDate) || (kind === 'landlord' && !r.landlordAddress.trim())) {
    return { label: service ? 'Add the customer and address' : kind === 'landlord' ? 'Add the landlord and address' : 'Add the customer and address', path: '/details' };
  }
  if (r.appliances.length === 0) return { label: service ? 'Add the boiler' : 'Add an appliance', path: '/appliance/new' };
  // A service record is for one boiler (recordProblems won't send it otherwise); extra ones are removed on the record's own page.
  if (service && r.appliances.length > 1) return { label: 'Remove the extra appliance – one boiler per service record', path: '' };
  const broken = r.appliances.findIndex((a) => (service ? serviceProblems(a, r.service ?? blankService()) : applianceProblems(a, kind)).length > 0);
  if (broken >= 0) return { label: service ? 'Finish the boiler' : `Finish appliance ${broken + 1}${r.appliances[broken].location ? ` (${r.appliances[broken].location})` : ''}`, path: `/appliance/${broken}` };
  if (!service) {
    const i = r.installation;
    if ([i.tightness, i.emergencyValveAccessible, i.bonding, i.pipeworkVisualOk, i.coAlarm].some((v) => v === null) || r.warningNoticeIssued === null) {
      return { label: 'Do the installation checks', path: '/installation' };
    }
  }
  if (!hasInk(r.engineerSignature)) return { label: 'Sign it', path: '/sign' };
  return { label: 'Ready to send', path: '' };
}
