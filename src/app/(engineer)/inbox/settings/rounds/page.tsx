import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { isFeatureOn } from '@/server/features';
import { rebookOn } from '@/server/rebook';
import { areaCounts, customerPins, roundsOf } from '@/server/rounds';
import { DEFAULT_TRAFFIC_FACTOR, isLondon } from '@/domain/route';
import { RoundMapLazy } from '@/components/inbox/round-map-lazy';
import type { MapPin } from '@/components/inbox/round-map';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, moreHub } from '@/components/inbox/tabs';
import { saveRoundsAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your service days' };

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const chip = 'flex min-h-[48px] min-w-[52px] items-center justify-center rounded-[12px] border-2 border-steel bg-white px-2 text-center font-bold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
/** SR3: pin colours for the customer map, Mon–Sat (DESIGN.md colours); no round day = grey. */
const DAY_COLOURS: Record<number, string> = { 1: '#2b63c6', 2: '#1f7a4a', 3: '#c2410c', 4: '#c8952a', 5: '#c62f25', 6: '#14213d' };
const NO_DAY = '#8a969c';
const STARTS = [['08:00', '8am'], ['09:00', '9am'], ['10:00', '10am']] as const;
/** SR5: London traffic choices (Assumed: Normal, +30%). */
const TRAFFIC = [[1, 'None'], [1.3, 'Normal (+30%)'], [1.5, 'Heavy (+50%)']] as const;

function DayChips({ name, days, checked, usually }: { name: string; days: number[]; checked: number[]; usually?: number | null }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {days.map((d) => (
        <label key={d} className="block">
          <input type="checkbox" name={name} value={d} defaultChecked={checked.includes(d)} className="peer sr-only" />
          <span className={chip}>{DAY[d]}{usually === d && <span className="sr-only"> (usually)</span>}</span>
          {usually === d && <span aria-hidden className="mt-0.5 block text-center text-[12px] font-semibold text-dim">usually</span>}
        </label>
      ))}
    </div>
  );
}

/** SR1: which day Gary is usually in each area. Next year's visits are pencilled in on that day. */
export default async function ServiceDaysPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { error, saved } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'serviceRounds') || !rebookOn(eng)) notFound();
  const rounds = roundsOf(eng);
  const db = await getDb();
  const postcodes = getProviders(db).postcodes;
  const counts = await areaCounts(db, eng, postcodes);
  const starts: (readonly [string, string])[] = STARTS.some(([v]) => v === rounds.start) ? [...STARTS] : [...STARTS, [rounds.start, rounds.start]];
  const fresh = rounds.areas.length === 0; // nothing saved yet: tick the usual days for him
  const rows = [
    ...counts,
    ...await Promise.all(rounds.areas.filter((a) => !counts.some((c) => c.outcode === a.outcode)).map(async (a) => ({
      outcode: a.outcode, areaName: (await postcodes.lookup(a.outcode).catch(() => null))?.areaName ?? null, count: 0, suggestedDay: null,
    }))),
  ];
  const days = [1, 2, 3, 4, 5, ...(eng.settings.workdays.includes(6) ? [6] : [])];
  const pins: MapPin[] = (await customerPins(db, getProviders(db), eng)).map((c) => ({
    point: c.point, label: c.day ? DAY[c.day].charAt(0) : '·', color: c.day ? DAY_COLOURS[c.day] : NO_DAY, title: `${c.outcode}${c.day ? ` – ${DAY[c.day]}` : ' – no round day'}`,
  }));
  const keyDays = [...new Set(rounds.areas.flatMap((a) => a.days))].sort();
  const london = isLondon(eng.basePostcode) || rows.some((a) => isLondon(a.outcode));
  const traffic = rounds.trafficFactor ?? DEFAULT_TRAFFIC_FACTOR;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Your service days" sub="Services and gas checks done in rounds" back={moreHub(eng)} />
      {pins.length > 0 && (
        <section aria-label="Where your customers are" data-testid="customer-map-section">
          <RoundMapLazy pins={pins} height="34dvh" testId="customer-map" />
          <p className="flex flex-wrap gap-x-3 gap-y-1 px-[18px] pt-2 text-sm text-dim">
            {keyDays.map((d) => <span key={d} className="inline-flex items-center gap-1"><span aria-hidden className="inline-block h-3 w-3 rounded-full" style={{ background: DAY_COLOURS[d] }} />{DAY[d]}</span>)}
            <span className="inline-flex items-center gap-1"><span aria-hidden className="inline-block h-3 w-3 rounded-full" style={{ background: NO_DAY }} />No day yet</span>
          </p>
        </section>
      )}
      <form action={saveRoundsAction} className="space-y-4 px-[18px] pt-4">
        <p className="text-[16px]">Pick the day you’re usually in each area. We’ll offer customers that day.</p>
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        {saved && <p role="status" className="font-semibold text-van">Saved ✓</p>}
        <div className="space-y-3">
          {rows.map((a) => {
            const set = rounds.areas.find((x) => x.outcode === a.outcode)?.days ?? [];
            const checked = fresh && a.suggestedDay ? [a.suggestedDay] : set;
            return (
              <fieldset key={a.outcode} data-testid={`round-${a.outcode}`} className="rounded-[12px] bg-white p-4">
                <legend className="sr-only">{a.areaName ? `${a.areaName} ${a.outcode}` : a.outcode}</legend>
                <input type="hidden" name="area" value={a.outcode} />
                <p className="text-[17px] font-bold">{[a.areaName, a.outcode].filter(Boolean).join(' · ')}{a.count > 0 && <span className="font-normal text-dim"> · {a.count} a year</span>}</p>
                <DayChips name={`day_${a.outcode}`} days={days} checked={checked} usually={a.suggestedDay} />
              </fieldset>
            );
          })}
          <fieldset className="rounded-[12px] bg-white p-4">
            <legend className="sr-only">Another area</legend>
            <label className="block"><span className="font-semibold">Another area</span>
              <span className="block text-sm text-dim">The first part of the postcode, like SE13</span>
              <input name="newArea" autoCapitalize="characters" maxLength={4} className="mt-1 min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base" />
            </label>
            <DayChips name="day_new" days={days} checked={[]} />
          </fieldset>
        </div>
        <div className="space-y-3 rounded-[12px] bg-white p-4">
          <label className="block"><span className="block font-semibold">Services a day</span>
            <input name="perDay" type="number" inputMode="numeric" min={1} max={12} defaultValue={rounds.perDay} className="mt-1 min-h-12 w-28 rounded-[12px] border-2 border-steel bg-white px-3 text-[18px] font-bold" />
          </label>
          <fieldset>
            <legend className="font-semibold">Start at</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {starts.map(([v, label]) => (
                <label key={v} className="block">
                  <input type="radio" name="start" value={v} defaultChecked={rounds.start === v} className="peer sr-only" />
                  <span className={chip}>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-[14.5px] text-dim">Each visit is an hour, back to back. Gas safety records are never booked after they’re due.</p>
          {london && (
            <fieldset data-testid="london-traffic">
              <legend className="font-semibold">London traffic</legend>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {TRAFFIC.map(([v, label]) => (
                  <label key={v} className="block">
                    <input type="radio" name="traffic" value={v} defaultChecked={traffic === v} className="peer sr-only" />
                    <span className={chip}>{label}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[14.5px] text-dim">Road maps don’t know about traffic. This adds time in London on weekdays.</p>
            </fieldset>
          )}
        </div>
        <button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Save</button>
      </form>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
