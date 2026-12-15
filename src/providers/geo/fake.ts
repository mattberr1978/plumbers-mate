/**
 * SR3: the demo's map points and road times – no network. Real postcodes used in the demo have their real points
 * (looked up once on postcodes.io, 12 Dec 2026); made-up ones in a known district (SE12 9ZZ) get a steady spot
 * near the middle of that district, so every demo stop shows on the map. No road times or road route (SR5): the
 * demo is honest that its driving times are estimates.
 */
import type { Point } from '@/domain/route';
import { outcodeOf } from '@/domain/postcode';
import type { Geo } from '../types';

const POINTS: Record<string, [number, number]> = {
  'BR1 4LE': [51.42316, -0.00586], 'BR1 5DH': [51.42272, 0.02121],
  'SE12 0AA': [51.4492, 0.01314], 'SE12 0AB': [51.44953, 0.01296], 'SE12 0PS': [51.44323, 0.01476], 'SE12 0TL': [51.44869, 0.01025],
  'SE12 8AA': [51.45075, 0.01404], 'SE12 8AJ': [51.45301, 0.0174], 'SE12 8LH': [51.45075, 0.01015], 'SE12 8LJ': [51.45099, 0.00728],
  'SE12 8LX': [51.45185, 0.01], 'SE12 8NT': [51.45364, 0.00655], 'SE12 8QF': [51.45623, 0.00799],
  'SE12 9BT': [51.44418, 0.02648], 'SE12 9JD': [51.44897, 0.01583], 'SE12 9QR': [51.43096, 0.03091],
  'SE13 5AA': [51.4596, -0.00594], 'SE13 5AB': [51.45949, -0.00478], 'SE13 5BS': [51.46163, 0.0026], 'SE13 5HZ': [51.45582, -0.00416],
  'SE13 6EN': [51.45108, -0.00159], 'SE13 6EP': [51.45087, -0.00337], 'SE13 6RH': [51.45206, -0.00977], 'SE13 7DS': [51.46199, -0.01439],
  'SE3 7AA': [51.47717, 0.01827], 'SE3 9RW': [51.46453, 0.01174], 'SE4 1AB': [51.45285, -0.03105],
  'SE6 1AA': [51.44531, -0.00618], 'SE6 1QL': [51.43595, 0.00496], 'SE6 2AA': [51.44828, -0.01493],
  'SE9 1QP': [51.45976, 0.06512], 'SE9 4AB': [51.42851, 0.04698], 'SE9 6TU': [51.46454, 0.05083],
};

/** Middles of the demo's postcode districts (postcodes.io). */
export const OUTCODES: Record<string, [number, number]> = {
  SE1: [51.4992, -0.0914], SE3: [51.469, 0.0203], SE4: [51.461, -0.0352], SE6: [51.4385, -0.0165], SE9: [51.4451, 0.0549],
  SE10: [51.4849, 0.0008], SE12: [51.4445, 0.0199], SE13: [51.4596, -0.0097], SE18: [51.4845, 0.0723], SE23: [51.4415, -0.0491],
  SE26: [51.4278, -0.0546], BR1: [51.412, 0.0209], BR3: [51.4046, -0.0297], DA15: [51.4416, 0.0981], DA16: [51.4648, 0.1062],
  SW11: [51.4688, -0.1628], SW4: [51.4614, -0.1386], SW12: [51.4459, -0.153], SW16: [51.4204, -0.1285], SW17: [51.4297, -0.165], SW18: [51.4513, -0.1925], N1: [51.5378, -0.097], E14: [51.5062, -0.0181],
};

const pt = ([lat, lng]: [number, number]): Point => ({ lat, lng });

/** A steady spot within ~700 m of the district's middle for a made-up postcode. */
function nearby(postcode: string, mid: [number, number]): Point {
  let h = 0;
  for (const c of postcode) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const angle = ((h % 360) * Math.PI) / 180;
  const r = 0.002 + ((h >>> 9) % 40) / 10000; // 0.002–0.006 degrees
  return { lat: mid[0] + r * Math.cos(angle), lng: mid[1] + (r * Math.sin(angle)) / Math.cos((mid[0] * Math.PI) / 180) };
}

export function fakeGeo(): Geo {
  return {
    async points(postcodes) {
      const out = new Map<string, Point>();
      for (const pc of postcodes) {
        const known = POINTS[pc];
        const mid = OUTCODES[outcodeOf(pc)];
        if (known) out.set(pc, pt(known));
        else if (mid && /\s\d[A-Z]{2}$/.test(pc)) out.set(pc, nearby(pc, mid));
      }
      return out;
    },
    async outcodePoint(outcode) {
      const mid = OUTCODES[outcode.trim().toUpperCase()];
      return mid ? pt(mid) : null;
    },
    async roadMinutes() {
      return null;
    },
    async route() {
      return null;
    },
  };
}
