// AP7: the pieces Book it and New job share, so both look the same: a small grey heading, a week strip of day tiles
// with a dot on days that already have work, time chips, and the "Text them the booking" switch.
import { BOOKING_SLOTS, SLOT_HOURS, exactTimeOptions, type BookingSlot } from '@/domain/booking';
import { formatHour } from '@/domain/time';
import type { DayTile } from './booking-ui';

/** A fieldset with the small grey caps heading the Run 9 groups use (the words stay as written for screen readers). */
export function Step({ title, children, testId, className = '' }: { title: string; children: React.ReactNode; testId?: string; className?: string }) {
  return (
    <fieldset className={`mx-4 mt-6 min-w-0 first:mt-4 ${className}`} data-testid={testId}>
      <legend className="float-left w-full px-4 pb-1.5 text-[13px] font-semibold tracking-[0.04em] text-dim uppercase">{title}</legend>
      <div className="clear-both">{children}</div>
    </fieldset>
  );
}

const pick = 'peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
/** A chip that's a radio: white, turns van-dark when picked. `chipBase` has no height or colour, for smaller or tinted chips. */
export const chipBase = `flex items-center justify-center rounded-[12px] px-2 text-center text-[15px] leading-tight font-semibold text-van ${pick}`;
export const chipCls = `${chipBase} min-h-[52px] bg-white`;

/** Day tiles, seven to a row: "Wed" over "23", and a dot when there's already work that day. */
export function WeekStrip({ tiles, name, checked, required }: { tiles: DayTile[]; name: string; checked: string | null; required?: boolean }) {
  return (
    <div className="grid grid-cols-7 gap-1" data-testid="week-strip">
      {tiles.map((d) => (
        <label key={d.value} className="block">
          <input type="radio" name={name} value={d.value} required={required} defaultChecked={checked === d.value} className="peer sr-only" />
          <span className="sr-only">{d.spoken}</span>
          <span aria-hidden className={`flex h-[60px] flex-col items-center justify-center rounded-[12px] bg-white ${d.weekend ? 'text-dim' : 'text-van'} ${pick}`}>
            <span className="text-[13px] leading-none">{d.top}</span>
            <span className="py-0.5 font-cond text-[22px] leading-none font-bold">{d.num}</span>
            <span className="flex h-2 items-center gap-0.5" data-busy={d.jobs || undefined}>
              {d.jobs > 0 ? <span className="size-1.5 rounded-full bg-current" /> : d.mon ? <span className="text-[10px] leading-none">{d.mon}</span> : null}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}

/** Morning · Afternoon · Evening · All day, then "At a time" with its time. One of them is picked already. */
export function TimeChips({ slot, time }: { slot: BookingSlot | null; time: string }) {
  return (
    <>
      <div className="grid grid-cols-4 gap-1">
        {BOOKING_SLOTS.filter((s): s is Exclude<BookingSlot, 'exact'> => s !== 'exact').map((s) => (
          <label key={s} className="block">
            <input type="radio" name="slot" value={s} required defaultChecked={slot === s} className="peer sr-only" />
            <span className={`${chipCls} flex-col`}>{SLOT_HOURS[s].label.replace(/ \S+$/, '')}{' '}<span className="text-[13px] font-normal opacity-75">{SLOT_HOURS[s].label.split(' ').pop()}</span></span>
          </label>
        ))}
      </div>
      <div className="mt-1 flex items-center gap-1">
        <label className="block flex-1">
          <input type="radio" name="slot" value="exact" required defaultChecked={slot === 'exact'} className="peer sr-only" />
          <span className={chipCls}>At a time</span>
        </label>
        <select name="time" aria-label="Start time" defaultValue={time} className="min-h-[52px] flex-1 rounded-[12px] bg-white px-3 text-[17px] text-van">
          {exactTimeOptions().map((t) => <option key={t} value={t}>{formatHour(t)}</option>)}
        </select>
      </div>
    </>
  );
}

/** "Text them the booking" as a switch (a checkbox underneath, so it posts textThem=yes when on). */
export function TextSwitch({ on, label = 'Text them the booking', extra }: { on: boolean; label?: string; extra?: React.ReactNode }) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3 pb-2" data-testid="text-switch">
      <span className="min-w-0"><span className="block text-[17px] font-semibold text-van">{label}</span>{extra}</span>
      <input type="checkbox" role="switch" name="textThem" value="yes" defaultChecked={on}
        className="relative h-[31px] w-[51px] shrink-0 cursor-pointer appearance-none rounded-full bg-steel transition-colors before:absolute before:top-[2px] before:left-[2px] before:size-[27px] before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-go checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cold" />
    </label>
  );
}
