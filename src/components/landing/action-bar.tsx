'use client';

import { useEffect, useState, type ReactNode } from 'react';

/** Phone: the one action within thumb reach. It steps aside while the form it leads to is on screen, so it never covers it. */
export default function ActionBar({ hideAt, children }: { hideAt: string; children: ReactNode }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const el = document.getElementById(hideAt);
    if (!el) return;
    const seen = new IntersectionObserver(([e]) => setHidden(e.isIntersecting));
    seen.observe(el);
    return () => seen.disconnect();
  }, [hideAt]);
  return <div data-testid="action-bar" className={`fixed inset-x-0 bottom-0 z-40 border-t border-van-2 bg-van p-3 md:hidden ${hidden ? 'invisible' : ''}`}>{children}</div>;
}
