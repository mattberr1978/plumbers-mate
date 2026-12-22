'use client';

import { useState } from 'react';
import { plainBtn } from '@/components/ui/grouped';

/**
 * UX2: which property the job is at. With exactly one property it's chosen already and shown as one line with "Change"
 * (the radios stay in the form, so it saves exactly as before). Otherwise the list is shown as it always was.
 */
export default function WhereList({ one, children }: { one: string | null; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const list = <div className="grid gap-1" data-testid="pick-where">{children}</div>;
  if (!one) return list;
  return (
    <>
      <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4" data-testid="where-one">
        <b className="min-w-0 truncate text-[17px] font-semibold text-van">{one}</b>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={plainBtn}>{open ? 'Done' : 'Change'}</button>
      </div>
      <div hidden={!open} className="mt-1">{list}</div>
    </>
  );
}
