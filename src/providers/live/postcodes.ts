import { extractPostcode, outcodeOf } from '@/domain/postcode';
import { safeError } from '@/lib/safe-error';
import { withHardLimit } from '../hard-limit';
import type { PostcodeInfo, PostcodeLookup } from '../types';

/**
 * Real postcodes from postcodes.io (free, no key). Only the postcode is sent. The area is the borough or district
 * ("Lewisham"). A made-up postcode is null, so a garbled one is asked for again; if the service is down the postcode
 * is kept, without its area name.
 */
export function postcodesIoLookup(opts: { fetch?: typeof fetch; limitMs?: number } = {}): PostcodeLookup {
  const f = opts.fetch ?? fetch;
  return {
    async lookup(pc) {
      const postcode = extractPostcode(pc);
      if (!postcode) return null;
      const outcode = outcodeOf(postcode);
      const plain: PostcodeInfo = { postcode, outcode, areaName: null };
      const ask = async (): Promise<PostcodeInfo | null> => {
        try {
          const res = await f(`https://api.postcodes.io/${postcode.includes(' ') ? 'postcodes' : 'outcodes'}/${encodeURIComponent(postcode)}`);
          if (res.status === 404) return null;
          if (!res.ok) return plain;
          const d = ((await res.json()) as { result?: { admin_district?: string | string[] | null } }).result?.admin_district;
          return { ...plain, areaName: (Array.isArray(d) ? d[0] : d) || null };
        } catch (e) {
          console.error('Postcode lookup failed:', safeError(e));
          return plain;
        }
      };
      return withHardLimit(ask, opts.limitMs ?? 3000, async () => plain, 'Postcode lookup');
    },
  };
}
