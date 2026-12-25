import { createHash } from 'node:crypto';

/**
 * A copy's id is worked out from the stop it came from, so moving the same stop twice (a double tap, or two phones)
 * can't make two copies, and we can always find where a stop went ("Finish early", feature dayTally).
 */
export function copyId(from: string): string {
  const h = createHash('sha256').update(`moved:${from}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
