/**
 * Gas rate (meter timing): two meter readings a timed gap apart → how much gas the appliance burns, as a volume an
 * hour and as heat input in kW. Pure maths. The figures below are the usual UK natural-gas ones (Assumed – easy to
 * change here): calorific value 38.7 MJ/m³ (10.76 kWh/m³ gross), 1,040 Btu/ft³, and net = gross ÷ 1.11.
 */
export type MeterUnits = 'metric' | 'imperial';

/** kWh in one cubic metre of natural gas, gross (38.7 MJ/m³ ÷ 3.6). */
export const KWH_PER_M3_GROSS = 10.76;
/** Btu in one cubic foot of natural gas, gross. */
export const BTU_PER_FT3_GROSS = 1040;
export const BTU_PER_KWH = 3412;
/** Gross to net (the water vapour's heat isn't counted in net). */
export const GROSS_TO_NET = 1.11;
/** Assumed: more than this far from the data plate is worth a second look. */
export const PLATE_TOLERANCE_PCT = 5;

export interface GasRate {
  /** Gas used during the test (m³ or ft³). */
  used: number;
  /** m³/h (metric) or ft³/h (imperial). */
  perHour: number;
  grossKw: number;
  netKw: number;
}

/** A reading typed with a comma or spaces ("12 345,678") → 12345.678, or null if it isn't a number. */
export function readingOf(text: string): number | null {
  const t = text.trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** The gas rate from two readings `seconds` apart, or null when the readings or the time don't make sense. */
export function gasRate(units: MeterUnits, before: number, after: number, seconds: number): GasRate | null {
  const used = after - before;
  if (!(seconds >= 10) || !(used > 0)) return null;
  const perHour = (used * 3600) / seconds;
  const gross = units === 'metric' ? perHour * KWH_PER_M3_GROSS : (perHour * BTU_PER_FT3_GROSS) / BTU_PER_KWH;
  return { used: round(used, 4), perHour: round(perHour, 3), grossKw: round(gross, 1), netKw: round(gross / GROSS_TO_NET, 1) };
}

/** How far the measured net input is from the data plate's, in % (+ over, − under), or null with no plate figure. */
export function againstPlate(netKw: number, plateKw: number | null): { pct: number; outside: boolean } | null {
  if (!plateKw || plateKw <= 0) return null;
  const pct = round(((netKw - plateKw) / plateKw) * 100, 1);
  return { pct, outside: Math.abs(pct) > PLATE_TOLERANCE_PCT };
}
