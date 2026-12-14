import { describe, expect, it } from 'vitest';
import { liveGeo, geoTravelTime } from '@/providers/geo/live';
import { fakeGeo } from '@/providers/geo/fake';

type Call = { url: string; body: string | null; headers: Record<string, string> };
function fakeFetch(answer: (url: string) => { status: number; json: unknown }) {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: (init?.body as string) ?? null, headers: (init?.headers as Record<string, string>) ?? {} });
    const a = answer(url);
    return new Response(JSON.stringify(a.json), { status: a.status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const pts = [{ lat: 51.45, lng: 0.014 }, { lat: 51.46, lng: 0.065 }];

describe('live geo', () => {
  it('sends only postcodes to postcodes.io and skips ones it does not know', async () => {
    const { f, calls } = fakeFetch(() => ({ status: 200, json: { result: [
      { query: 'SE12 8AA', result: { latitude: 51.45075, longitude: 0.01404 } },
      { query: 'ZZ9 9ZZ', result: null },
    ] } }));
    const got = await liveGeo({ fetch: f }).points(['SE12 8AA', 'ZZ9 9ZZ']);
    expect(got.get('SE12 8AA')).toEqual({ lat: 51.45075, lng: 0.01404 });
    expect(got.has('ZZ9 9ZZ')).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.postcodes.io/postcodes');
    expect(JSON.parse(calls[0].body!)).toEqual({ postcodes: ['SE12 8AA', 'ZZ9 9ZZ'] });
  });

  it('road minutes from OpenRouteService, sending only map points, key in the header', async () => {
    const { f, calls } = fakeFetch(() => ({ status: 200, json: { durations: [[0, 600], [630, 0]] } }));
    const grid = await liveGeo({ fetch: f, orsKey: 'k-test', orsUrl: 'https://ors.example/' }).roadMinutes(pts);
    expect(grid).toEqual([[null, 10], [11, null]]);
    expect(calls[0].url).toBe('https://ors.example/v2/matrix/driving-car');
    expect(calls[0].headers.authorization).toBe('k-test');
    expect(JSON.parse(calls[0].body!)).toEqual({ locations: [[0.014, 51.45], [0.065, 51.46]], metrics: ['duration'] });
    expect(calls[0].url).not.toContain('k-test');
  });

  it('over quota (429) → null, so the estimate is used', async () => {
    const { f } = fakeFetch(() => ({ status: 429, json: { error: 'Quota exceeded' } }));
    expect(await liveGeo({ fetch: f, orsKey: 'k', orsUrl: 'https://ors.example' }).roadMinutes(pts)).toBeNull();
  });

  it('a network error → null, not a crash', async () => {
    const f = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    expect(await liveGeo({ fetch: f, orsKey: 'k', orsUrl: 'https://ors.example' }).roadMinutes(pts)).toBeNull();
    expect((await liveGeo({ fetch: f }).points(['SE12 8AA'])).size).toBe(0);
  });

  it('a stalled call gives up after the time limit', async () => {
    const f = (() => new Promise(() => {})) as unknown as typeof fetch;
    const t = Date.now();
    expect(await liveGeo({ fetch: f, orsKey: 'k', orsUrl: 'https://ors.example', limitMs: 50 }).roadMinutes(pts)).toBeNull();
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it('with no key (or no address) it never calls OpenRouteService', async () => {
    const { f, calls } = fakeFetch(() => ({ status: 200, json: {} }));
    expect(await liveGeo({ fetch: f }).roadMinutes(pts)).toBeNull();
    expect(await liveGeo({ fetch: f, orsKey: 'k' }).roadMinutes(pts)).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe('live geo: the day\'s road route (SR5)', () => {
  const three = [...pts, { lat: 51.47, lng: 0.02 }];
  const answer = (segments: unknown[], coordinates: unknown[] = Array.from({ length: 1200 }, (_, i) => [0.01 + i / 1e5, 51.45 + i / 1e5])) =>
    ({ status: 200, json: { type: 'FeatureCollection', features: [{ geometry: { type: 'LineString', coordinates }, properties: { segments } }] } });
  const live = (f: typeof fetch, limitMs?: number) => liveGeo({ fetch: f, orsKey: 'k-test', orsUrl: 'https://ors.example/', limitMs });

  it('posts the points in visiting order as [lng, lat], key in the header; leg seconds and a thinned line back', async () => {
    const { f, calls } = fakeFetch(() => answer([{ duration: 600.4 }, { duration: 0 }]));
    const r = await live(f).route(three);
    expect(calls[0].url).toBe('https://ors.example/v2/directions/driving-car/geojson');
    expect(calls[0].headers.authorization).toBe('k-test');
    expect(calls[0].url).not.toContain('k-test');
    expect(JSON.parse(calls[0].body!)).toEqual({ coordinates: [[0.014, 51.45], [0.065, 51.46], [0.02, 51.47]] });
    expect(r!.legSeconds).toEqual([600.4, 0]);
    expect(r!.line).toHaveLength(500);
    expect(r!.line[0]).toEqual([0.01, 51.45]);
  });

  it('fewer segments than legs → null (no half-road day)', async () => {
    const { f } = fakeFetch(() => answer([{ duration: 600 }]));
    expect(await live(f).route(three)).toBeNull();
  });

  it('a segment with no duration → null', async () => {
    const { f } = fakeFetch(() => answer([{ duration: 600 }, {}]));
    expect(await live(f).route(three)).toBeNull();
  });

  it('not 200 → null', async () => {
    const { f } = fakeFetch(() => ({ status: 404, json: { error: { code: 2010, message: 'Could not find routable point' } } }));
    expect(await live(f).route(three)).toBeNull();
  });

  it('no key or no address → null without calling', async () => {
    const { f, calls } = fakeFetch(() => answer([{ duration: 1 }]));
    expect(await liveGeo({ fetch: f }).route(pts)).toBeNull();
    expect(await liveGeo({ fetch: f, orsKey: 'k' }).route(pts)).toBeNull();
    expect(await liveGeo({ fetch: f, orsUrl: 'https://ors.example' }).route(pts)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('a stalled call gives up after the time limit', async () => {
    const f = (() => new Promise(() => {})) as unknown as typeof fetch;
    const t = Date.now();
    expect(await live(f, 50).route(pts)).toBeNull();
    expect(Date.now() - t).toBeLessThan(1000);
  });
});

describe('fake geo and travel times from it', () => {
  it('real demo postcodes have their points; made-up ones sit in their district; unknown districts are missing', async () => {
    const got = await fakeGeo().points(['SE12 8AA', 'SE12 9ZZ', 'ZZ9 9ZZ']);
    expect(got.get('SE12 8AA')).toEqual({ lat: 51.45075, lng: 0.01404 });
    expect(Math.abs(got.get('SE12 9ZZ')!.lat - 51.4445)).toBeLessThan(0.01);
    expect(got.has('ZZ9 9ZZ')).toBe(false);
  });

  it('SR5: no road times or road route in the demo – it says its times are estimates', async () => {
    expect(await fakeGeo().roadMinutes(pts)).toBeNull();
    expect(await fakeGeo().route(pts)).toBeNull();
  });

  it('travel times from district points', async () => {
    const t = geoTravelTime(fakeGeo());
    expect(await t.minutesFrom('SE12', 'SE9 1QP')).toBeGreaterThan(3);
    expect(await t.minutesBetween('SE12', 'ZZ9')).toBeNull();
  });
});
