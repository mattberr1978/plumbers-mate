import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { directionsLink } from '@/domain/phone-apps';
import { SLOT_HOURS } from '@/domain/route-day';
import { ADDRESS_REMOVED, ROUTE_STOP_RETENTION_DAYS } from '@/domain/retention';
import { NO_ACCESS_REASONS, getStop, stopDay } from '@/server/route-day';
import { earlierNoAccess, nth } from '@/server/contracts';
import { dayLabel } from '@/domain/booking';
import { money } from '@/domain/contract-pay';
import { tallyOn } from '@/server/tally';
import { requireEngineer } from '@/server/session';
import { listHome } from '@/server/today';
import { londonDate, systemClock } from '@/domain/time';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { FoldRow, primaryBtn } from '@/components/ui/grouped';
import { markStopAction } from '../../../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Stop' };

const big = 'flex min-h-[52px] w-full items-center justify-center rounded-[12px] text-[17px] font-semibold';
const chip = 'flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel bg-white px-2 text-center font-bold peer-checked:border-alarm peer-checked:bg-alarm peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
/** "Flat 5, 80 Upper Tooting Road" rather than just "Flat 5". */
const shortAddress = (a: string) => { const p = a.split(',').map((x) => x.trim()); return /^(flat|apartment|unit)\b/i.test(p[0]) && p[1] ? `${p[0]}, ${p[1]}` : p[0]; };
const STATUS = { todo: 'To do', later: 'Later', done: 'Done ✓', no_access: 'No access ✕' } as const;

/** RD: one stop – directions, Done, No access (reason, photos, note) or Later; Undo once finished. */
export default async function StopPage({ params, searchParams }: { params: Promise<{ id: string; sid: string }>; searchParams: Promise<{ na?: string; error?: string }> }) {
  const { id, sid } = await params;
  const { na, error } = await searchParams;
  const eng = await requireEngineer();
  const db = await getDb();
  const s = await getStop(db, eng, sid);
  if (!s || s.dayId !== id) notFound();
  // Earlier no-access visits at this address (any list): which attempt this is, for the landlord's no-access process.
  const before = (await earlierNoAccess(db, eng, [s])).get(s.id) ?? [];
  // One tap has already saved the no access: the same form adds the reason, photos or a note to it.
  const adding = tallyOn(eng) && s.status === 'no_access' && !!na;
  const open = s.status === 'todo' || s.status === 'later' || adding;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={shortAddress(s.address)} sub={`${SLOT_HOURS[s.slot].label}${s.ref ? ` · Job ${s.ref}` : ''} · ${STATUS[s.status]}`} back={{ href: `/inbox/route/${id}`, label: 'The list' }} />
      <div className="space-y-3 px-4 pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}
        <p className="rounded-[12px] bg-white p-4 text-[17px]" data-testid="stop-address">{s.address}{s.address === ADDRESS_REMOVED && ` after ${ROUTE_STOP_RETENTION_DAYS} days, with any note and photos.`}</p>
        {before.length > 0 && (
          <p className="rounded-[12px] bg-ochre-soft p-3 font-semibold text-ochre-ink" data-testid="stop-attempts">
            {s.status === 'no_access' ? `No access – ${nth(before.length + 1)} attempt in ${ROUTE_STOP_RETENTION_DAYS} days.` : `This would be the ${nth(before.length + 1)} attempt in ${ROUTE_STOP_RETENTION_DAYS} days.`} No access before on {before.map((d) => dayLabel(d)).join(', ')}.
          </p>
        )}
        {s.payPence !== null && <p className="text-dim" data-testid="stop-pay">{s.status === 'done' ? 'Earned' : 'Paid for no access'}: <b>{money(s.payPence)}</b></p>}
        {s.address !== ADDRESS_REMOVED && <a href={directionsLink(s.address)} className={primaryBtn}>Directions</a>}

        {open ? (
          <>
            {!na && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <form action={markStopAction.bind(null, s.id)}><input type="hidden" name="status" value="done" /><button className={`${big} bg-go text-white`}>Done ✓</button></form>
                  <Link href={`/inbox/route/${id}/stop/${s.id}?na=1`} className={`${big} bg-alarm-soft text-alarm`}>No access</Link>
                </div>
                <form action={markStopAction.bind(null, s.id)} className="text-center"><input type="hidden" name="status" value="later" /><button className="inline-flex min-h-11 items-center px-3 text-[17px] font-semibold text-cold-ink">Do it later</button></form>
              </>
            )}
            <form action={markStopAction.bind(null, s.id)} encType="multipart/form-data" className={`space-y-3 rounded-[12px] bg-white p-4 ${na ? '' : 'hidden'}`} data-testid="no-access-form">
              <input type="hidden" name="status" value="no_access" />
              <h2 className="text-[22px] font-bold text-alarm">No access</h2>
              <fieldset>
                <legend className="font-semibold">What happened?</legend>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {NO_ACCESS_REASONS.map(([k, label], i) => (
                    <label key={k} className="block"><input type="radio" name="reason" value={k} defaultChecked={s.reason ? s.reason === k : i === 0} className="peer sr-only" /><span className={chip}>{label}</span></label>
                  ))}
                </div>
              </fieldset>
              <label className="block font-semibold">Photos <span className="font-normal text-dim">(the door, the card you left – up to 6)</span>
                <input type="file" name="photos" accept="image/*" capture="environment" multiple className="mt-1 block w-full text-base" />
              </label>
              <div className="overflow-hidden rounded-[12px] bg-enamel"><FoldRow title="Add a note" sub="Optional" open={!!s.note}>
                <label className="block p-4 font-semibold">Note
                  <textarea name="note" rows={2} defaultValue={s.note ?? ''} className="mt-1 block w-full rounded-[12px] border-2 border-steel px-3 py-2 text-base" />
                </label>
              </FoldRow></div>
              <button className={`${big} bg-alarm text-white`}>Save no access</button>
            </form>
            {na && !adding && <Link href={`/inbox/route/${id}/stop/${s.id}`} className="block text-center font-bold text-van underline">It was done after all</Link>}
            {adding && <form action={markStopAction.bind(null, s.id)} className="text-center"><input type="hidden" name="status" value="done" /><button className="inline-flex min-h-11 items-center px-3 font-bold text-van underline">It was done after all</button></form>}
          </>
        ) : (
          <div className="space-y-3 rounded-[12px] bg-white p-4">
            {s.status === 'no_access' && <p><b>{NO_ACCESS_REASONS.find(([k]) => k === s.reason)?.[1] ?? 'No access'}</b>{s.note ? ` – ${s.note}` : ''}</p>}
            {s.photoKeys.length > 0 && (
              <div className="grid grid-cols-3 gap-2" data-testid="stop-photos">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {s.photoKeys.map((k) => <img key={k} src={`/api/files/${k}`} alt="No access photo" className="aspect-square w-full rounded-[8px] object-cover" />)}
              </div>
            )}
            {tallyOn(eng) && s.status === 'no_access' && <Link href={`/inbox/route/${id}/stop/${s.id}?na=1`} className={`${big} bg-enamel text-van`}>Change the reason or add a photo</Link>}
            <form action={markStopAction.bind(null, s.id)}>
              <input type="hidden" name="status" value="todo" /><input type="hidden" name="back" value="stop" />
              <button className={`${big} bg-enamel text-van`}>Undo – back on the list</button>
            </form>
          </div>
        )}
      </div>
      <AppTabs eng={eng} active={listHome(eng, (await stopDay(db, eng, s.id)) ?? '', londonDate(systemClock.now()), '').tab} />
    </main>
  );
}
