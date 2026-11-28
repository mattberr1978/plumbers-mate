import type { EngineerSettings } from './types';

export type TravelBand = 'green' | 'amber' | 'red' | 'outside' | 'unknown';

export function travelBand(min: number | null | undefined, s: EngineerSettings): TravelBand {
  if (min === null || min === undefined) return 'unknown';
  const b = s.travelBands;
  if (min > b.max) return 'outside';
  if (min < b.green) return 'green';
  if (min <= b.amber) return 'amber';
  return 'red';
}
