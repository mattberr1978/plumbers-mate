'use client';

import { useActionState } from 'react';
import type { HoursForm } from '@/server/settings';
import { awayAction, saveHoursAction, type AwayState, type HoursState } from './actions';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // show Monday first
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const label = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}${m ? ':30' : ''}${h >= 12 ? 'pm' : 'am'}`;
};
const select = 'min-h-12 rounded-[12px] border-2 border-steel bg-white px-2 text-base';

function TimeSelect({ name, value, disabled }: { name: string; value: string; disabled?: boolean }) {
  return (
    <select name={name} defaultValue={value} disabled={disabled} className={select} aria-label={name.includes('from') ? 'From' : 'To'}>
      {TIMES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
    </select>
  );
}

export function HoursFormView({ initial }: { initial: HoursForm }) {
  const [state, action, pending] = useActionState<HoursState, FormData>(saveHoursAction, { ok: true, errors: {} });
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="daysShown" value="1" />
      <fieldset className="space-y-2">
        <legend className="mb-2 font-cond text-[22px] font-semibold">When calls ring your phone</legend>
        <p className="text-sm text-dim">Outside these times, callers get the answerphone and a text saying when you’ll call back.</p>
        {ORDER.map((i) => {
          const d = initial.days[i];
          return (
            <div key={i} className="rounded-[12px] bg-white p-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex min-h-12 min-w-36 items-center gap-3 font-semibold">
                  <input type="checkbox" name={`day${i}_on`} defaultChecked={d.on} className="size-6 accent-van" />
                  {DAY_NAMES[i]}
                </label>
                <div className="flex items-center gap-2">
                  <TimeSelect name={`day${i}_from`} value={d.from} />
                  <span className="text-dim">to</span>
                  <TimeSelect name={`day${i}_to`} value={d.to} />
                </div>
              </div>
              {state.errors[`days.${i}`] && <p className="mt-1 text-sm font-semibold text-alarm">{state.errors[`days.${i}`]}</p>}
            </div>
          );
        })}
      </fieldset>

      {state.saved && <p role="status" className="rounded-[10px] bg-[#e4f1ea] p-3 font-semibold text-go">Saved.</p>}
      {!state.ok && <p role="alert" className="rounded-[10px] bg-alarm-soft p-3 font-semibold text-alarm">Please fix the highlighted times.</p>}
      <button disabled={pending} className="min-h-14 w-full rounded-[12px] bg-van text-lg font-bold text-white disabled:opacity-50">{pending ? 'Saving…' : 'Save hours'}</button>
    </form>
  );
}

/** Ringing, summary text, instant alerts and the Google review link – the Alerts and texts page. */
export function AlertsFormView({ initial, showBigJob = false, showReview = false }: { initial: HoursForm; showBigJob?: boolean; showReview?: boolean }) {
  const [state, action, pending] = useActionState<HoursState, FormData>(saveHoursAction, { ok: true, errors: {} });
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="alertsShown" value="1" />
      <fieldset className="space-y-3 rounded-[12px] bg-white p-4">
        <legend className="sr-only">Ringing and alerts</legend>
        <label className="flex min-h-12 items-center gap-3 font-semibold">
          <input type="checkbox" name="ringThrough" defaultChecked={initial.ringThrough} className="size-6 accent-van" />
          Ring my phone during my hours
        </label>
        <label className="flex flex-wrap items-center gap-3">
          <span>Ring for</span>
          <select name="ringSeconds" defaultValue={String(initial.ringSeconds)} className={select}>
            {[10, 15, 20, 25, 30, 35, 40].map((n) => <option key={n} value={n}>{n} seconds</option>)}
          </select>
          <span>before the answerphone</span>
        </label>
        {state.errors.ringSeconds && <p className="text-sm font-semibold text-alarm">{state.errors.ringSeconds}</p>}
        <label className="flex flex-wrap items-center gap-3">
          <span>Send me a summary text at</span>
          <TimeSelect name="digestTime" value={initial.digestTime} />
        </label>
        <label className="flex min-h-12 items-center gap-3">
          <input type="checkbox" name="urgentAlert" defaultChecked={initial.urgentAlert} className="size-6 accent-van" />
          Text me straight away about “no heating” calls
        </label>
        {showBigJob && (
          <label className="flex min-h-12 items-center gap-3">
            <input type="hidden" name="bigJobShown" value="1" />
            <input type="checkbox" name="bigJobAlert" defaultChecked={initial.bigJobAlert !== false} className="size-6 accent-van" />
            Text me straight away about big jobs
          </label>
        )}
      </fieldset>

      {showReview && (
        <fieldset className="space-y-2 rounded-[12px] bg-white p-4">
          <legend className="sr-only">Google reviews</legend>
          <input type="hidden" name="reviewShown" value="1" />
          <label className="block font-semibold" htmlFor="reviewLink">Google review link</label>
          <p className="text-sm text-dim">When you tap Done, the customer gets one text the next morning asking for a review. Leave this blank and nothing is sent.</p>
          <input id="reviewLink" name="reviewLink" type="url" inputMode="url" placeholder="https://g.page/r/…" defaultValue={initial.reviewLink ?? ''} className="min-h-12 w-full rounded-[10px] border border-steel bg-white px-3 text-base" />
          {state.errors.reviewLink && <p className="text-sm font-semibold text-alarm">{state.errors.reviewLink}</p>}
        </fieldset>
      )}

      {state.saved && <p role="status" className="rounded-[10px] bg-[#e4f1ea] p-3 font-semibold text-go">Saved.</p>}
      {!state.ok && <p role="alert" className="rounded-[10px] bg-alarm-soft p-3 font-semibold text-alarm">Please fix the highlighted boxes.</p>}
      <button disabled={pending} className="min-h-14 w-full rounded-[12px] bg-van text-lg font-bold text-white disabled:opacity-50">{pending ? 'Saving…' : 'Save'}</button>
    </form>
  );
}

export function AwayFormView({ current, options }: { current: string | null; options: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState<AwayState, FormData>(awayAction, { ok: true });
  return (
    <form action={action} className="space-y-3 p-4">
      <p className="text-sm text-dim">Calls go to the answerphone and customers are told the day you’re back.</p>
      <label className="flex flex-wrap items-center gap-3">
        <span>Back on</span>
        <select name="until" defaultValue={current ?? ''} className={select}>
          <option value="" disabled>Pick a day…</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      {state.error && <p className="text-sm font-semibold text-alarm">{state.error}</p>}
      <div className="flex gap-2">
        <button disabled={pending} className="min-h-12 flex-1 rounded-[12px] bg-van font-semibold text-white">{current ? 'Change' : 'I’m away'}</button>
        {current && <button name="clear" value="1" disabled={pending} className="min-h-12 flex-1 rounded-[12px] border-2 border-steel bg-white font-semibold">I’m back</button>}
      </div>
    </form>
  );
}
