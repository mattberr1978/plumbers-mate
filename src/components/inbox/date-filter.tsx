'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

export interface FilterChip { key: string; label: string }
export interface FilterState { range?: string; from?: string; to?: string; q?: string; status?: string }

const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

/**
 * Date chips (+ date pickers, optional search and status) for a list page. The page does the filtering from the web address;
 * this remembers the last choice for the session and puts it back when the page is opened with nothing chosen.
 */
export function DateFilter({ path, chips, state, search, statuses, jump, resultCount, active, remember = true, compact = false }: {
  path: string;
  chips: FilterChip[];
  state: FilterState;
  search?: string;
  statuses?: FilterChip[];
  jump?: boolean;
  resultCount: number;
  active: boolean;
  /** Put the last choice back when the page opens with nothing chosen. Off for Jobs with the new layout (N3): it opens on Today. */
  remember?: boolean;
  /** AP5: one quiet "Find by date" row that opens the chips and the date pickers, instead of showing them all the time. */
  compact?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const key = `filter:${path}`;
  const current = params.toString();
  useEffect(() => {
    if (!remember) return;
    if (current) { sessionStorage.setItem(key, current === 'all=1' ? '' : current); return; }
    const saved = sessionStorage.getItem(key);
    if (saved) router.replace(`${path}?${saved}`);
  }, [current, key, path, router, remember]);

  const keep = { q: state.q, status: state.status };
  const chipCls = (on: boolean) => `inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-[15px] font-bold ${on ? 'bg-van text-white' : 'bg-white text-van border border-steel'}`;
  const searched = [state.q && `“${state.q}”`, state.range && chips.find((c) => c.key === state.range)?.label, !state.range && (state.from || state.to) && `${state.from ?? ''}${state.to && state.to !== state.from ? ` to ${state.to}` : ''}`, state.status && statuses?.find((s) => s.key === state.status)?.label].filter(Boolean).join(' · ');

  return (
    <div className="space-y-2.5 px-[18px] pt-3" data-testid="date-filter">
      {search && (
        <form action={path} className="flex gap-2">
          {state.range && <input type="hidden" name="range" value={state.range} />}
          {state.from && <input type="hidden" name="from" value={state.from} />}
          {state.to && <input type="hidden" name="to" value={state.to} />}
          {state.status && <input type="hidden" name="status" value={state.status} />}
          <input type="search" name="q" defaultValue={state.q ?? ''} placeholder={search} aria-label="Search" className="min-h-12 min-w-0 flex-1 rounded-[12px] border border-steel bg-white px-3 text-base" />
          <button className="min-h-12 rounded-[12px] bg-van px-4 font-bold text-white">Search</button>
        </form>
      )}
      {compact ? (
        <details className="rounded-[12px] bg-white" open={Boolean(state.range || state.from || state.to || state.status)}>
          <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-[15px] font-bold">Find by date</summary>
          <div className="space-y-2.5 pb-3">
      <div className="-mx-[18px] flex gap-2 overflow-x-auto px-[18px] pb-0.5 [scrollbar-width:none]" role="group" aria-label="Pick dates">
        {chips.map((c) => (
          <Link key={c.key} href={`${path}${qs({ ...keep, range: state.range === c.key ? undefined : c.key, ...(state.range === c.key ? { all: '1' } : {}) })}`} aria-pressed={state.range === c.key} className={chipCls(state.range === c.key)}>{c.label}</Link>
        ))}
      </div>
      {statuses && (
        <div className="-mx-[18px] flex gap-2 overflow-x-auto px-[18px] pb-0.5 [scrollbar-width:none]" role="group" aria-label="Status">
          {statuses.map((s) => (
            <Link key={s.key} href={`${path}${qs({ range: state.range, from: state.from, to: state.to, q: state.q, status: state.status === s.key ? undefined : s.key, ...(state.status === s.key && !state.range && !state.from && !state.q ? { all: '1' } : {}) })}`} aria-pressed={state.status === s.key} className={chipCls(state.status === s.key)}>{s.label}</Link>
          ))}
        </div>
      )}
      {jump && (
        <form action={path} className="flex items-center gap-2">
          <label htmlFor="jump-date" className="text-[15px] font-bold">Jump to date</label>
          <input id="jump-date" type="date" name="from" defaultValue={state.from && state.from === state.to ? state.from : ''} required className="min-h-12 min-w-0 flex-1 rounded-[12px] border border-steel bg-white px-3 text-base" />
          <button className="min-h-12 rounded-[12px] bg-van px-4 font-bold text-white">Go</button>
        </form>
      )}
      <details className="rounded-[12px] bg-white" open={Boolean((state.from && state.from !== state.to) || (state.to && !state.range && state.from !== state.to))}>
        <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-[15px] font-bold">Pick dates</summary>
        <form action={path} className="flex flex-wrap items-end gap-2 px-4 pb-4">
          {state.q && <input type="hidden" name="q" value={state.q} />}
          {state.status && <input type="hidden" name="status" value={state.status} />}
          <label className="text-sm">From<input type="date" name="from" defaultValue={state.range ? '' : state.from ?? ''} className="mt-1 block min-h-12 rounded-[12px] border border-steel px-3 text-base" /></label>
          <label className="text-sm">To<input type="date" name="to" defaultValue={state.range ? '' : state.to ?? ''} className="mt-1 block min-h-12 rounded-[12px] border border-steel px-3 text-base" /></label>
          <button className="min-h-12 rounded-[12px] bg-van px-4 font-bold text-white">Show</button>
        </form>
      </details>
          </div>
        </details>
      ) : (
        <>
      <div className="-mx-[18px] flex gap-2 overflow-x-auto px-[18px] pb-0.5 [scrollbar-width:none]" role="group" aria-label="Pick dates">
        {chips.map((c) => (
          <Link key={c.key} href={`${path}${qs({ ...keep, range: state.range === c.key ? undefined : c.key, ...(state.range === c.key ? { all: '1' } : {}) })}`} aria-pressed={state.range === c.key} className={chipCls(state.range === c.key)}>{c.label}</Link>
        ))}
      </div>
      {statuses && (
        <div className="-mx-[18px] flex gap-2 overflow-x-auto px-[18px] pb-0.5 [scrollbar-width:none]" role="group" aria-label="Status">
          {statuses.map((s) => (
            <Link key={s.key} href={`${path}${qs({ range: state.range, from: state.from, to: state.to, q: state.q, status: state.status === s.key ? undefined : s.key, ...(state.status === s.key && !state.range && !state.from && !state.q ? { all: '1' } : {}) })}`} aria-pressed={state.status === s.key} className={chipCls(state.status === s.key)}>{s.label}</Link>
          ))}
        </div>
      )}
      {jump && (
        <form action={path} className="flex items-center gap-2">
          <label htmlFor="jump-date" className="text-[15px] font-bold">Jump to date</label>
          <input id="jump-date" type="date" name="from" defaultValue={state.from && state.from === state.to ? state.from : ''} required className="min-h-12 min-w-0 flex-1 rounded-[12px] border border-steel bg-white px-3 text-base" />
          <button className="min-h-12 rounded-[12px] bg-van px-4 font-bold text-white">Go</button>
        </form>
      )}
      <details className="rounded-[12px] bg-white" open={Boolean((state.from && state.from !== state.to) || (state.to && !state.range && state.from !== state.to))}>
        <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-[15px] font-bold">Pick dates</summary>
        <form action={path} className="flex flex-wrap items-end gap-2 px-4 pb-4">
          {state.q && <input type="hidden" name="q" value={state.q} />}
          {state.status && <input type="hidden" name="status" value={state.status} />}
          <label className="text-sm">From<input type="date" name="from" defaultValue={state.range ? '' : state.from ?? ''} className="mt-1 block min-h-12 rounded-[12px] border border-steel px-3 text-base" /></label>
          <label className="text-sm">To<input type="date" name="to" defaultValue={state.range ? '' : state.to ?? ''} className="mt-1 block min-h-12 rounded-[12px] border border-steel px-3 text-base" /></label>
          <button className="min-h-12 rounded-[12px] bg-van px-4 font-bold text-white">Show</button>
        </form>
      </details>
        </>
      )}
      {active && resultCount === 0 && (
        <p data-testid="filter-empty" className="rounded-[12px] bg-white p-4">Nothing found for {searched || 'that'}. <Link href={`${path}?all=1`} className="font-bold underline">Clear</Link></p>
      )}
      {active && resultCount > 0 && <p className="text-sm text-dim"><Link href={`${path}?all=1`} className="font-bold underline">Clear</Link> · showing {searched}</p>}
    </div>
  );
}
