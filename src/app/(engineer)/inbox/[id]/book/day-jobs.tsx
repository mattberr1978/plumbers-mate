'use client';

import { useEffect, useRef, useState } from 'react';

type Job = { when: string; name: string; area: string | null; pencilled: boolean };
type Best = { time: string; timeLabel: string; extra: number | null; after: string | null; before: string | null; jobsThatDay: number };

/** "Between Ola Bankole and Martin Gee · about +6 min extra driving" */
export function fitWords(b: Best): string {
  const where = b.jobsThatDay === 0 ? 'Nothing else booked that day' : b.after && b.before ? `Between ${b.after} and ${b.before}` : b.after ? `After ${b.after}` : `Before ${b.before}`;
  const drive = b.extra !== null && b.jobsThatDay > 0 ? (b.extra <= 2 ? ' · on your way – hardly any extra driving' : ` · about +${b.extra} min extra driving`) : '';
  return where + drive;
}

/** BS: what else is on the day Gary has picked, so he books around it. Reads the surrounding form. */
export default function DayJobs({ jobs, labels, fields = 'book', best, canSuggest = false }: { jobs: Record<string, Job[]>; labels: Record<string, string>; fields?: 'book' | 'newJob'; best?: Record<string, Best>; canSuggest?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [date, setDate] = useState<string | null>(null);
  const [used, setUsed] = useState<string | null>(null);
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
  /** Exact time, that time: set the form as if Gary had tapped them (no reload, nothing he typed is lost). */
  const applyTime = (time: string) => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const exact = form.querySelector<HTMLInputElement>('input[name=slot][value=exact]');
    const select = form.querySelector<HTMLSelectElement>('select[name=time]');
    if (exact) exact.checked = true;
    if (select) select.value = time;
    form.dispatchEvent(new Event('change', { bubbles: true }));
    setUsed(time);
  };
  if (!date) return <div ref={ref} />;
  const fit = best?.[date];
  const list = jobs[date] ?? [];
  const label = labels[date] ?? new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <div ref={ref} className="mt-2 rounded-[12px] border-2 border-steel bg-white p-3" data-testid="day-jobs" aria-live="polite">
      {canSuggest && (fit ? (
        <div className="mb-3 rounded-[10px] bg-[#e6f3ec] p-3" data-testid="day-best">
          <p className="font-bold text-go">Best time on {label}: {fit.timeLabel}</p>
          <p className="text-[15px] text-van-2">{fitWords(fit)}</p>
          <button type="button" onClick={() => applyTime(fit.time)} className="mt-2 min-h-11 rounded-[10px] bg-go px-4 font-bold text-white" data-testid="use-best">
            {used === fit.time ? `Using ${fit.timeLabel} ✓` : `Use ${fit.timeLabel}`}
          </button>
        </div>
      ) : best && (
        <p className="mb-3 rounded-[10px] bg-alarm-soft p-3 text-[15px] font-semibold text-alarm" data-testid="day-best">No gap left on {label} for this job{date in best ? '' : ' – try another day, or pick a time yourself'}.</p>
      ))}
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
