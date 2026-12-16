'use client';

import { useEffect, useRef, useState } from 'react';

type Job = { when: string; name: string; area: string | null; pencilled: boolean };

/** BS: what else is on the day Gary has picked, so he books around it. Reads the surrounding form. */
export default function DayJobs({ jobs, labels, fields = 'book' }: { jobs: Record<string, Job[]>; labels: Record<string, string>; fields?: 'book' | 'newJob' }) {
  const ref = useRef<HTMLDivElement>(null);
  const [date, setDate] = useState<string | null>(null);
  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const read = () => {
      const f = new FormData(form);
      if (fields === 'newJob') {
        // New job: "day" is a date, "pick" (then the Date box) or "later" (not booked yet).
        const day = f.get('day') as string | null;
        setDate(day === 'pick' ? ((f.get('pickDate') as string | null) || null) : day && /^\d{4}-/.test(day) ? day : null);
      } else setDate(((f.get('laterDate') as string | null) || (f.get('date') as string | null)) ?? null);
    };
    read();
    form.addEventListener('change', read);
    return () => form.removeEventListener('change', read);
  }, [fields]);
  if (!date) return <div ref={ref} />;
  const list = jobs[date] ?? [];
  const label = labels[date] ?? new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <div ref={ref} className="mt-2 rounded-[12px] border-2 border-steel bg-white p-3" data-testid="day-jobs" aria-live="polite">
      <p className="font-bold">{list.length ? `Already on ${label}` : `Nothing else on ${label} yet`}</p>
      {list.length > 0 && (
        <ul className="mt-1 space-y-1">
          {list.map((j, i) => (
            <li key={i} className="flex gap-3 text-[15px]">
              <span className="w-[5rem] shrink-0 font-bold">{j.when}</span>
              <span className="min-w-0 flex-1 truncate">{j.name}{j.area ? <span className="text-dim"> · {j.area}</span> : null}{j.pencilled ? <span className="text-ochre-ink"> · pencilled</span> : null}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
