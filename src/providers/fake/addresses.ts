import { extractPostcode, outcodeOf } from '@/domain/postcode';
import type { AddressFinder, FoundAddress } from '../types';

/**
 * Demo only: made-up streets (gas-themed so nobody mistakes them for real ones) for the postcodes around Lee.
 * Any other postcode finds nothing, so Gary types it in himself – just as he would if a real lookup came back empty.
 */
export const FAKE_STREETS: Record<string, string> = {
  SE3: 'Pilot Light Lane',
  SE6: 'Flue Pipe Close',
  SE9: 'Copper Coil Road',
  SE12: 'Radiator Row',
  SE13: 'Thermocouple Mews',
};

export function fakeAddressFinder(): AddressFinder {
  return {
    async find(raw) {
      const postcode = extractPostcode(raw);
      if (!postcode || !postcode.includes(' ')) return [];
      const street = FAKE_STREETS[outcodeOf(postcode)];
      if (!street) return [];
      // The same postcode always finds the same houses: a few even numbers and one flat.
      const inward = postcode.slice(-3);
      const start = 2 * ([...inward].reduce((n, c) => n + c.charCodeAt(0), 0) % 20) + 2;
      const houses: FoundAddress[] = [0, 2, 4, 6, 8].map((i) => ({ line1: `${start + i} ${street}`, line2: '', town: 'London', postcode }));
      houses.splice(2, 0, { line1: `Flat 1, ${start + 3} ${street}`, line2: '', town: 'London', postcode });
      return houses;
    },
  };
}
