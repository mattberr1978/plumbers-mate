'use client';

import { useState } from 'react';
import { RoundMapLazy } from '@/components/inbox/round-map-lazy';
import type { MapPin } from '@/components/inbox/round-map';

/**
 * AP2: the day's map, folded. It only loads once opened (so the list shows straight away and the map gets its real
 * size). Same row look as `FoldRow` in src/components/ui/grouped.tsx, which can't tell us when it opens.
 */
export function MapFold({ pins, line, note }: { pins: MapPin[]; line: React.ComponentProps<typeof RoundMapLazy>['line']; note?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group" data-testid="day-map-fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-[52px] w-full cursor-pointer list-none items-center gap-3 px-4 py-2.5 text-left active:bg-enamel [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] leading-snug font-semibold text-van">Map</span>
          {note && <span className="block truncate text-[15px] leading-snug text-dim" data-testid="straight-line">{note}</span>}
        </span>
        <span aria-hidden className="shrink-0 text-[20px] leading-none text-steel transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-steel/70">{open && <RoundMapLazy pins={pins} line={line} />}</div>
    </details>
  );
}
