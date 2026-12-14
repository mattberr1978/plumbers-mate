'use client';

/**
 * SR3: a map of pins (OpenFreeMap tiles, MapLibre). Numbered pins in visiting order joined by a line for a round
 * day, or coloured dots for the customer map. SR5: the line follows the roads (solid), or is dashed when it's only a
 * straight line between the pins. Loads only where it's used. A phone without WebGL gets no map and
 * no error – the list underneath still has everything.
 */
import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Point } from '@/domain/route';

export interface MapPin { point: Point; label: string; color?: string; title: string; targetId?: string }
/** The day's line as [lng, lat] pairs: along the roads (`road`), or straight between the pins. */
export interface MapLine { coords: [number, number][]; road: boolean }

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';

function hasWebGl(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function RoundMap({ pins, line = null, height = '45dvh', testId = 'round-map' }: { pins: MapPin[]; line?: MapLine | null; height?: string; testId?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [off, setOff] = useState(false);

  useEffect(() => {
    if (!box.current || pins.length === 0) return;
    if (!hasWebGl()) { setOff(true); return; }
    let map: import('maplibre-gl').Map | null = null;
    let gone = false;
    (async () => {
      const maplibregl = (await import('maplibre-gl')).default;
      if (gone || !box.current) return;
      try {
        map = new maplibregl.Map({ container: box.current, style: STYLE, attributionControl: { compact: true }, center: [pins[0].point.lng, pins[0].point.lat], zoom: 12 });
      } catch {
        setOff(true);
        return;
      }
      map.on('error', () => undefined); // no tiles (offline) still leaves the pins and the list
      for (const pin of pins) {
        const el = document.createElement('button');
        el.type = 'button';
        el.textContent = pin.label;
        el.title = pin.title;
        el.setAttribute('aria-label', pin.title);
        el.style.cssText = `min-width:30px;height:30px;padding:0 6px;border-radius:15px;border:2px solid #fff;background:${pin.color ?? '#1f2d36'};color:#fff;font:700 15px/26px system-ui,sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.4);cursor:pointer`;
        if (pin.targetId) el.addEventListener('click', () => document.getElementById(pin.targetId!)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        new maplibregl.Marker({ element: el }).setLngLat([pin.point.lng, pin.point.lat]).addTo(map);
      }
      const bounds = new maplibregl.LngLatBounds();
      for (const pin of pins) bounds.extend([pin.point.lng, pin.point.lat]);
      for (const c of line?.coords ?? []) bounds.extend(c);
      const m = map;
      // Fit once the box has its real size (and again when the style has loaded), so every pin shows.
      const fit = () => { m.resize(); m.fitBounds(bounds, { padding: { top: 40, bottom: 64, left: 40, right: 40 }, maxZoom: 15, duration: 0 }); };
      requestAnimationFrame(fit);
      m.on('load', fit);
      if (line && line.coords.length > 1) {
        m.on('load', () => {
          m.addSource('route', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line.coords } } });
          m.addLayer({
            id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#c2410c', 'line-width': 4, 'line-opacity': 0.8, ...(line.road ? {} : { 'line-dasharray': [2, 2] }) },
          });
        });
      }
    })().catch(() => setOff(true));
    return () => { gone = true; map?.remove(); };
  }, [pins, line]);

  if (off || pins.length === 0) return null;
  return <div ref={box} data-testid={testId} style={{ height }} className="w-full bg-enamel" />;
}
