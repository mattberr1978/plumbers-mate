/**
 * CW: contract work – the contracts Gary works lists for (rates per visit, CIS), what each week earned from the
 * route day lists that belong to a contract, the payments that arrived, and whether one came in short.
 */
import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { withTenant } from '@/db/client';
import { contractPayments, contracts, routeDays, routeStops, type Contract, type Engineer, type RouteStop } from '@/db/schema';
import { CIS_RATES, NO_RATES, afterCis, payGap, taxMonth, weekStart, type ContractRates } from '@/domain/contract-pay';
import { isFeatureOn } from './features';

export class ContractError extends Error {}
const UUID = /^[0-9a-f-]{36}$/i;
export const contractsOn = (eng: Engineer) => isFeatureOn(eng, 'contractWork') && isFeatureOn(eng, 'routeDay');

export async function listContracts(db: Db, eng: Engineer, all = false): Promise<Contract[]> {
  if (!contractsOn(eng)) return [];
  return withTenant(db, eng.id, (tx) => tx.select().from(contracts).where(all ? undefined : eq(contracts.active, true)).orderBy(asc(contracts.name)));
}

export async function getContract(db: Db, eng: Engineer, id: string | null | undefined): Promise<Contract | null> {
  if (!id || !UUID.test(id) || !contractsOn(eng)) return null;
  const [c] = await withTenant(db, eng.id, (tx) => tx.select().from(contracts).where(eq(contracts.id, id)));
  return c ?? null;
}

const MAX_RATE = 100_000; // £1,000 a visit is plenty

/** Add or change a contract. Rates in pence. */
export async function saveContract(db: Db, eng: Engineer, input: { id?: string | null; name: string; cisRate: number; rates: ContractRates; active?: boolean }): Promise<Contract> {
  if (!contractsOn(eng)) throw new ContractError('Contract work is switched off');
  const name = input.name.trim().slice(0, 60);
  if (!name) throw new ContractError('Give the contract a name, like the company that sends the lists');
  if (!(CIS_RATES as readonly number[]).includes(input.cisRate)) throw new ContractError('Pick 20%, 30% or paid gross for CIS');
  const rates: ContractRates = { ...NO_RATES };
  for (const k of Object.keys(NO_RATES) as (keyof ContractRates)[]) {
    const v = Math.round(Number(input.rates[k] ?? 0));
    if (!Number.isFinite(v) || v < 0 || v > MAX_RATE) throw new ContractError('Rates must be between £0 and £1,000');
    rates[k] = v;
  }
  return withTenant(db, eng.id, async (tx) => {
    if (input.id) {
      const [row] = await tx.update(contracts).set({ name, cisRate: input.cisRate, rates, active: input.active ?? true }).where(eq(contracts.id, input.id)).returning();
      if (!row) throw new ContractError('Contract not found');
      return row;
    }
    const [row] = await tx.insert(contracts).values({ engineerId: eng.id, name, cisRate: input.cisRate, rates }).returning();
    return row;
  });
}

export interface PayWeek {
  weekStart: string;
  done: number;
  noAccess: number;
  gross: number;
  cis: number;
  /** What should arrive (gross − CIS). */
  net: number;
  received: number;
  payments: { id: string; amount: number; receivedOn: string; note: string | null }[];
  /** received − net; negative = short. Null until a payment is logged. */
  gap: number | null;
  short: boolean;
}

/** Each week with finished visits or payments for this contract, newest first. */
export async function payWeeks(db: Db, eng: Engineer, contract: Contract, limit = 12): Promise<PayWeek[]> {
  const { stops, pays } = await withTenant(db, eng.id, async (tx) => ({
    stops: await tx.select({ day: routeDays.day, status: routeStops.status, pay: routeStops.payPence }).from(routeStops)
      .innerJoin(routeDays, eq(routeStops.dayId, routeDays.id))
      .where(and(eq(routeDays.contractId, contract.id), isNotNull(routeStops.payPence))),
    pays: await tx.select().from(contractPayments).where(eq(contractPayments.contractId, contract.id)).orderBy(desc(contractPayments.receivedOn)),
  }));
  const weeks = new Map<string, PayWeek>();
  const week = (ws: string) => {
    let w = weeks.get(ws);
    if (!w) { w = { weekStart: ws, done: 0, noAccess: 0, gross: 0, cis: 0, net: 0, received: 0, payments: [], gap: null, short: false }; weeks.set(ws, w); }
    return w;
  };
  for (const s of stops) {
    const w = week(weekStart(s.day));
    if (s.status === 'done') w.done++; else if (s.status === 'no_access') w.noAccess++;
    w.gross += s.pay ?? 0;
  }
  for (const p of pays) {
    const w = week(p.weekStart);
    w.received += p.amountPence;
    w.payments.push({ id: p.id, amount: p.amountPence, receivedOn: p.receivedOn, note: p.note });
  }
  for (const w of weeks.values()) {
    const { cis, net } = afterCis(w.gross, contract.cisRate);
    w.cis = cis; w.net = net;
    if (w.payments.length) { const g = payGap(net, w.received); w.gap = g.gap; w.short = g.short; }
  }
  return [...weeks.values()].sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, limit);
}

export interface CisMonth { from: string; to: string; paid: number; cis: number }

/** CIS by tax month (6th–5th), from the payments received in it – to check against the contractor's monthly statement. */
export function cisMonths(weeks: PayWeek[], cisRate: number): CisMonth[] {
  const out = new Map<string, CisMonth>();
  for (const w of weeks) {
    for (const p of w.payments) {
      const m = taxMonth(p.receivedOn);
      const row = out.get(m.to) ?? { ...m, paid: 0, cis: 0 };
      row.paid += p.amount;
      // What was taken off to leave this payment: net = gross × (1 − rate) → CIS = net × rate / (100 − rate).
      row.cis += cisRate ? Math.round((p.amount * cisRate) / (100 - cisRate)) : 0;
      out.set(m.to, row);
    }
  }
  return [...out.values()].sort((a, b) => b.to.localeCompare(a.to));
}

/** Log money that arrived for a week's work. */
export async function recordPayment(db: Db, eng: Engineer, contract: Contract, input: { weekStart: string; amount: number; receivedOn: string; note?: string | null }): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.weekStart) || weekStart(input.weekStart) !== input.weekStart) throw new ContractError('Pick the week the work was done');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn)) throw new ContractError('Pick the day it arrived');
  if (!Number.isInteger(input.amount) || input.amount <= 0 || input.amount > 10_000_000) throw new ContractError('Type the amount that arrived, like 812.40');
  await withTenant(db, eng.id, (tx) => tx.insert(contractPayments).values({
    engineerId: eng.id, contractId: contract.id, weekStart: input.weekStart, amountPence: input.amount, receivedOn: input.receivedOn, note: input.note?.trim().slice(0, 200) || null,
  }));
}

export async function removePayment(db: Db, eng: Engineer, paymentId: string): Promise<void> {
  if (!UUID.test(paymentId)) return;
  await withTenant(db, eng.id, (tx) => tx.delete(contractPayments).where(eq(contractPayments.id, paymentId)));
}

const addressKey = (s: Pick<RouteStop, 'address' | 'postcode'>) =>
  `${(s.address.split(',')[0] ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')}|${(s.postcode ?? '').toUpperCase().replace(/\s/g, '')}`;

/**
 * Earlier no-access visits at each of these addresses (any list, any day before), oldest first – so the stop can say
 * "3rd attempt" and the landlord's no-access process has its dates. Matched on first line + postcode.
 */
export async function earlierNoAccess(db: Db, eng: Engineer, stops: RouteStop[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!stops.length) return out;
  const pcs = [...new Set(stops.flatMap((s) => (s.postcode ? [s.postcode] : [])))];
  if (!pcs.length) return out;
  const rows = await withTenant(db, eng.id, (tx) => tx.select({ id: routeStops.id, address: routeStops.address, postcode: routeStops.postcode, day: routeDays.day })
    .from(routeStops).innerJoin(routeDays, eq(routeStops.dayId, routeDays.id))
    .where(and(eq(routeStops.status, 'no_access'), inArray(routeStops.postcode, pcs))));
  for (const s of stops) {
    const key = addressKey(s);
    const dates = rows.filter((r) => r.id !== s.id && addressKey(r) === key).map((r) => r.day).sort();
    if (dates.length) out.set(s.id, dates);
  }
  return out;
}

/** "1st", "2nd", "3rd", "4th". */
export const nth = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
