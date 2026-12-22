'use client';

import { useEffect } from 'react';

/** AP2: a picked range that starts in the past opens on today, not on its first day. */
export function ScrollToToday({ id }: { id: string }) {
  useEffect(() => { document.getElementById(id)?.scrollIntoView({ block: 'start' }); }, [id]);
  return null;
}
