'use client';

import { useEffect } from 'react';

/** Remembers who introduced this visitor for 90 days. The first introducer wins, so an existing cookie is never replaced. */
export default function RefCookie({ slug }: { slug: string }) {
  useEffect(() => {
    if (/(?:^|; )pm_ref=/.test(document.cookie)) return;
    document.cookie = `pm_ref=${encodeURIComponent(slug)}; max-age=${90 * 86400}; path=/; SameSite=Lax`;
  }, [slug]);
  return null;
}
