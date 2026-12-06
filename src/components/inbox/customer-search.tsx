'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/**
 * Search box that filters as you type: after a short pause it puts the words in the page address (?q=) and the
 * server does the searching. No Search button; Enter still works. `keep` carries other bits of the address along.
 */
export function CustomerSearchBox({ q, keep = {}, placeholder = 'Name, phone, street or postcode' }: { q?: string; keep?: Record<string, string>; placeholder?: string }) {
  const router = useRouter();
  const path = usePathname();
  const [value, setValue] = useState(q ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepKey = JSON.stringify(keep);
  const go = (v: string) => {
    const p = new URLSearchParams(JSON.parse(keepKey) as Record<string, string>);
    if (v.trim()) p.set('q', v);
    router.replace(`${path}${p.size ? `?${p}` : ''}`, { scroll: false });
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); if (timer.current) clearTimeout(timer.current); go(value); }}>
      <input
        name="q" type="search" value={value} autoComplete="off" placeholder={placeholder} aria-label="Search customers"
        onChange={(e) => { const v = e.target.value; setValue(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => go(v), 250); }}
        className="min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base"
      />
    </form>
  );
}
