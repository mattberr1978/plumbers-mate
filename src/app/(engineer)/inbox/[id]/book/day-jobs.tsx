'use client';

import { useEffect, useRef, useState } from 'react';
import { fitWords } from './booking-ui';

type Job = { when: string; name: string; area: string | null; pencilled: boolean };
type Best = { time: string; timeLabel: string; extra: number | null; after: string | null; before: string | null; jobsThatDay: number };

/**
 * BS: what else is on the day Gary has picked, so he books around it. Reads the surrounding form.
 * AP7: on a day with work, the time that adds the least driving is picked for him (until he picks a time himself)
 * and labelled "least driving".
 */
export default function DayJobs({ jobs, labels, fields = 'book', best, canSuggest = false }: { jobs: Record<string, Job[]>; labels: Record<string, string>; fields?: 'book' | 'newJob'; best?: Record<string, Best>; canSuggest?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const [pick, setPick] = useState<{ date: string | null; time: string | null }>({ date: null, time: null });
  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const dateOf = (f: FormData) => {
      if (fields === 'newJob') {
        // New job: "day" is a date, "pick" (then the Date box) or "later" (not booked yet).
        const day = f.get('day') as string | null;
        return day === 'pick' ? ((f.get('pickDate') as string | null) || null) : day && /^\d{4}-/.test(day) ? day : null;
      }
      return ((f.get('laterDate') as string | null) || (f.get('date') as string | null)) ?? null;
    };
    const timeOf = (f: FormData) => (f.get('slot') === 'exact' ? (f.get('time') as string | null) : null);
    const read = (ev?: Event) => {
      const t = ev?.target as HTMLInputElement | null;
      if (ev?.isTrusted && (t?.name === 'slot' || t?.name === 'time')) touched.current = true;
      let f = new FormData(form);
      const date = dateOf(f);
      // A new day with work on it: move to its least-driving time, unless Gary has already chosen a time.
      const fit = date ? best?.[date] : undefined;
      const dayChanged = !!t && ['date', 'laterDate', 'day', 'pickDate'].includes(t.name);
      if (canSuggest && dayChanged && !touched.current && fit && fit.jobsThatDay > 0 && f.get('slot') !== 'allday') {
        const exact = form.querySelector<HTMLInputElement>('input[name=slot][value=exact]');
        const select = form.querySelector<HTMLSelectElement>('select[name=time]');
        if (exact && select) { exact.checked = true; select.value = fit.time; f = new FormData(form); }
      }
      setPick({ date, time: timeOf(f) });
    };
    read();
    form.addEventListener('change', read);
    return () => form.removeEventListener('change', read);
  }, [fields, best, canSuggest]);
  /** "Use 10am": set the form as if Gary had tapped them (no reload, nothing he typed is lost). */
  const applyTime = (time: string) => {
    const form = ref.current?.closest('form');
    const exact = form?.querySelector<HTMLInputElement>('input[name=slot][value=exact]');
    const select = form?.querySelector<HTMLSelectElement>('select[name=time]');
    if (!form || !exact || !select) return;
    exact.checked = true;
    select.value = time;
    form.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const { date } = pick;
  if (!date) return <div ref={ref} />;
  const fit = best?.[date];
  const list = jobs[date] ?? [];
  const label = labels[date] ?? new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const usingFit = !!fit && pick.time === fit.time;
  return (
    <div ref={ref} className="mt-2 divide-y divide-steel/70 overflow-hidden rounded-[12px] bg-white" data-testid="day-jobs" aria-live="polite">
      {canSuggest && fit && fit.jobsThatDay > 0 && (
        <div className="flex min-h-[52px] items-center gap-3 px-4 py-2" data-testid="day-best">
          <span className="min-w-0 flex-1">
            <span className={`block text-[17px] font-semibold ${usingFit ? 'text-go' : 'text-van'}`}>{usingFit ? '✓ ' : ''}{fit.timeLabel} · least driving</span>
            <span className="block truncate text-[15px] text-dim">{fitWords(fit)}</span>
          </span>
          {!usingFit && <button type="button" onClick={() => applyTime(fit.time)} className="min-h-11 shrink-0 px-1 text-[17px] font-semibold text-cold-ink" data-testid="use-best">Use {fit.timeLabel}</button>}
        </div>
      )}
      {canSuggest && !fit && best && (
        <p className="px-4 py-2.5 text-[15px] font-semibold text-alarm" data-testid="day-best">No gap left on {label} for this job{date in best ? '' : ' – try another day, or pick a time yourself'}.</p>
      )}
      {list.length ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1 text-[15px] font-semibold text-van">Already on {label}</span>
            <span className="rounded-full bg-enamel px-2 py-0.5 text-[15px] font-semibold text-van">{list.length}</span>
            <span aria-hidden className="text-[20px] leading-none text-steel transition-transform group-open:rotate-90">›</span>
          </summary>
          <ul className="space-y-0.5 px-4 pb-2.5">
            {list.map((j, i) => (
              <li key={i} className="flex gap-3 text-[15px]">
                <span className="w-[4.5rem] shrink-0 font-semibold">{j.when}</span>
                <span className="min-w-0 flex-1 truncate">{j.name}{j.area ? <span className="text-dim"> · {j.area}</span> : null}{j.pencilled ? <span className="text-ochre-ink"> · pencilled</span> : null}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="flex min-h-11 items-center px-4 text-[15px] font-semibold text-van">Nothing else on {label} yet</p>
      )}
    </div>
  );
}
