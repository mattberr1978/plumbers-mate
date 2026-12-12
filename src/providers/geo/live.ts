/**
 * SR3: real map points (postcodes.io – free, no key) and road minutes (OpenRouteService Matrix, driving-car –
 * free key). Only postcodes, and the map points they give, are sent. Every call has a 5-second limit; when
 * anything fails the caller falls back (no point → "no map point", no road minutes → "about" times).
 */
import { estimateMinutes, type Point } from '@/domain/route';
import { withHardLimit } from '../hard-limit';
import type { Geo, TravelTime } from '../types';
import { outcodeOf } from '@/domain/postcode';

const POSTCODES_IO = 'https://api.postcodes.io';
const LIMIT_MS = 5000;

export interface LiveGeoOptions {
  /** OpenRouteService key and base address (from Render's settings). Without both, roadMinutes is always null. */
  orsKey?: string;
  orsUrl?: string;
  fetch?: typeof fetch;
  limitMs?: number;
}

export function liveGeo(opts: LiveGeoOptions = {}): Geo {
  const f = opts.fetch ?? fetch;
  const ms = opts.limitMs ?? LIMIT_MS;
  const limited = <T>(call: () => Promise<T>, fallback: T, what: string) =>
    withHardLimit(() => call().catch((e) => { console.error(`${what} failed:`, (e as Error).message); return fallback; }), ms, async () => fallback, what);

  return {
    points: (postcodes) => limited(async () => {
      const out = new Map<string, Point>();
      for (let i = 0; i < postcodes.length; i += 100) {
        const res = await f(`${POSTCODES_IO}/postcodes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ postcodes: postcodes.slice(i, i + 100) }) });
        if (!res.ok) break;
        const body = (await res.json()) as { result?: { query: string; result: { latitude: number | null; longitude: number | null } | null }[] };
        for (const r of body.result ?? []) {
          if (r.result && typeof r.result.latitude === 'number' && typeof r.result.longitude === 'number') out.set(r.query, { lat: r.result.latitude, lng: r.result.longitude });
        }
      }
      return out;
    }, new Map<string, Point>(), 'Postcode map points'),

    outcodePoint: (outcode) => limited(async () => {
      const res = await f(`${POSTCODES_IO}/outcodes/${encodeURIComponent(outcode.trim().toUpperCase())}`);
      if (!res.ok) return null;
      const r = ((await res.json()) as { result?: { latitude: number | null; longitude: number | null } }).result;
      return r && typeof r.latitude === 'number' && typeof r.longitude === 'number' ? { lat: r.latitude, lng: r.longitude } : null;
    }, null as Point | null, 'Postcode district point'),

    roadMinutes: async (points) => {
      if (!opts.orsKey || !opts.orsUrl || points.length < 2) return null;
      return limited(async () => {
        const res = await f(`${opts.orsUrl!.replace(/\/+$/, '')}/v2/matrix/driving-car`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: opts.orsKey! },
          body: JSON.stringify({ locations: points.map((p) => [p.lng, p.lat]), metrics: ['duration'] }),
        });
        if (!res.ok) { console.error(`Road times: OpenRouteService said ${res.status}, using estimates`); return null; }
        const body = (await res.json()) as { durations?: (number | null)[][] };
        if (!Array.isArray(body.durations)) return null;
        return body.durations.map((row, i) => row.map((s, j) => (i === j || s === null ? null : Math.max(1, Math.round(s / 60)))));
      }, null as (number | null)[][] | null, 'Road times');
    },
  };
}

/** Travel times for the inbox from district middles and the estimate (no road-time calls: these run on every enquiry). */
export function geoTravelTime(geo: Geo): TravelTime {
  const between = async (a: string, b: string) => {
    const [pa, pb] = await Promise.all([geo.outcodePoint(outcodeOf(a)), geo.outcodePoint(outcodeOf(b))]);
    return pa && pb ? estimateMinutes(pa, pb) : null;
  };
  return { minutesFrom: between, minutesBetween: between };
}
