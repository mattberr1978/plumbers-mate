'use client';

import { useEffect, useState } from 'react';

/** UX6: the map folds away. Closed on phones, open from 768px up. It's only drawn while open, so it measures right. */
export function MapFold({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (window.matchMedia('(min-width: 768px)').matches) setOpen(true); }, []);
  return (
    <details className="group mx-4 mt-6 overflow-hidden rounded-[12px] bg-white" data-testid="route-map-fold" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1"><b className="block text-[17px]">Map</b><span className="block truncate text-[15px] text-dim">Where the stops are</span></span>
        <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
      </summary>
      {open && <div className="border-t border-steel/70">{children}</div>}
    </details>
  );
}
