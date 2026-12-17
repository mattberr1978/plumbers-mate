import { notFound } from 'next/navigation';
import { isFeatureOn } from '@/server/features';
import { rebookOn } from '@/server/rebook';
import { roundsOf } from '@/server/rounds';
import { DEFAULT_TRAFFIC_FACTOR, isLondon } from '@/domain/route';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, moreHub } from '@/components/inbox/tabs';
import { saveRoundsAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your days' };

const chip = 'flex min-h-[48px] min-w-[52px] items-center justify-center rounded-[12px] border-2 border-steel bg-white px-2 text-center font-bold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
const STARTS = [['08:00', '8am'], ['09:00', '9am'], ['10:00', '10am']] as const;
/** SR5: London traffic choices (Assumed: Normal, +30%). */
const TRAFFIC = [[1, 'None'], [1.3, 'Normal (+30%)'], [1.5, 'Heavy (+50%)']] as const;

/** How many visits fit in a day, when the day starts, and London traffic. Days build up on their own – no areas to set. */
export default async function YourDaysPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { error, saved } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'serviceRounds') || !rebookOn(eng)) notFound();
  const rounds = roundsOf(eng);
  const starts: (readonly [string, string])[] = STARTS.some(([v]) => v === rounds.start) ? [...STARTS] : [...STARTS, [rounds.start, rounds.start]];
  const traffic = rounds.trafficFactor ?? DEFAULT_TRAFFIC_FACTOR;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Your days" sub="Services a day and start time" back={moreHub(eng)} />
      <form action={saveRoundsAction} className="space-y-4 px-[18px] pt-4">
        <p className="text-[16px]">Next year’s services go on a day you’re already near them, so your days fill up area by area on their own.</p>
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        {saved && <p role="status" className="font-semibold text-van">Saved ✓</p>}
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
          {isLondon(eng.basePostcode) && (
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
