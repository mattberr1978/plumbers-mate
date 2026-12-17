/**
 * CW: contract pay – what a finished visit earns under a contract, the week it's paid for, CIS and the tax month.
 * Pure. CIS comes off labour only (contract visits are all labour here; parts are supplied by the contractor).
 */
import type { JobType } from './route-day';

export interface ContractRates { lgsr: number; service: number; repair: number; other: number; noAccess: number }
export const NO_RATES: ContractRates = { lgsr: 0, service: 0, repair: 0, other: 0, noAccess: 0 };
export const CIS_RATES = [20, 30, 0] as const;
export type CisRate = (typeof CIS_RATES)[number];

/** Pence for one stop: done → that job type's rate; no access → the no-access rate (often nothing); otherwise null. */
export function stopPay(rates: ContractRates, jobType: JobType, status: string): number | null {
  if (status === 'done') return rates[jobType] ?? 0;
  if (status === 'no_access') return rates.noAccess ?? 0;
  return null;
}

/** CIS on a gross amount, rounded to the penny, and what should arrive. */
export function afterCis(grossPence: number, cisRate: number): { cis: number; net: number } {
  const cis = Math.round((grossPence * cisRate) / 100);
  return { cis, net: grossPence - cis };
}

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Monday of the week a date falls in (contract pay is weekly). */
export function weekStart(date: string): string {
  const t = Date.parse(`${date}T12:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Mon 0 … Sun 6
  return iso(t - dow * DAY);
}

/** The CIS tax month a payment date falls in: 6th to the 5th of the next month, labelled by its end ("to 5 Jan 2027"). */
export function taxMonth(date: string): { from: string; to: string } {
  const [y, m, d] = date.split('-').map(Number);
  const startMonth = d >= 6 ? m : m - 1;
  const sy = startMonth < 1 ? y - 1 : y;
  const sm = startMonth < 1 ? 12 : startMonth;
  const ey = sm === 12 ? sy + 1 : sy;
  const em = sm === 12 ? 1 : sm + 1;
  const p = (n: number) => String(n).padStart(2, '0');
  return { from: `${sy}-${p(sm)}-06`, to: `${ey}-${p(em)}-05` };
}

/** "£1,234.50" from pence. */
export const money = (pence: number) => `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "24", "24.5", "£24.50" → pence, or null. */
export function pounds(text: string): number | null {
  const t = text.trim().replace(/[£,\s]/g, '');
  if (!t) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** How far the money that arrived is from what should have (pence; negative = short). Within £1 counts as right. */
export function payGap(expectedNet: number, received: number): { gap: number; short: boolean; over: boolean } {
  const gap = received - expectedNet;
  return { gap, short: gap < -100, over: gap > 100 };
}
