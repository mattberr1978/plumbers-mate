import travelSe12 from '../../../data/travel-se12.json';
import { extractPostcode, outcodeOf } from '@/domain/postcode';
import type { PostcodeLookup, TravelTime } from '../types';

const AREA_NAMES: Record<string, string> = {
  SE1: 'Southwark', SE3: 'Blackheath', SE4: 'Brockley', SE6: 'Catford', SE9: 'Eltham', SE10: 'Greenwich', SE12: 'Lee',
  SE13: 'Lewisham', SE18: 'Woolwich', SE23: 'Forest Hill', SE26: 'Sydenham', BR1: 'Bromley', BR3: 'Beckenham',
  DA15: 'Sidcup', DA16: 'Welling', SW11: 'Battersea', N1: 'Islington', E14: 'Poplar',
};

const TABLES: Record<string, Record<string, number>> = { SE12: travelSe12 as Record<string, number> };

export function fakeTravelTime(): TravelTime {
  return {
    async minutesFrom(baseOutcode, destPostcode) {
      const table = TABLES[outcodeOf(baseOutcode)];
      if (!table) return null;
      return table[outcodeOf(destPostcode)] ?? null;
    },
    // Demo estimate from each area's distance to SE12 (no real map in the demo); a real provider replaces this.
    async minutesBetween(from, to) {
      const a = outcodeOf(from);
      const b = outcodeOf(to);
      if (a === b) return 5;
      const table = TABLES.SE12;
      const ta = table[a];
      const tb = table[b];
      if (ta === undefined || tb === undefined) return null;
      return Math.max(5, Math.round(Math.abs(ta - tb) + Math.min(ta, tb) * 0.4));
    },
  };
}

export function fakePostcodeLookup(): PostcodeLookup {
  return {
    async lookup(pc) {
      const found = extractPostcode(pc);
      if (!found) return null;
      const outcode = outcodeOf(found);
      return { postcode: found, outcode, areaName: AREA_NAMES[outcode] ?? null };
    },
  };
}
