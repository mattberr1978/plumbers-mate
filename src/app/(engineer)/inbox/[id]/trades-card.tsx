import type { Engineer, Enquiry } from '@/db/schema';
import type { Db } from '@/db/client';
import { TRADES, guestStatus } from '@/domain/guests';
import { guestLink, listGuests, listUpdates } from '@/server/guests';
import { whenLabel } from '@/components/inbox/bits';
import CopyToGasApp from './copy-to-gasapp';
import { inviteGuestAction, postTradesUpdateAction, removeGuestAction } from './guest-actions';

const field = 'mt-1 min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base';
const label = 'block text-[15px] font-bold text-dim';

/** L1: the other trades on this job (builder, electrician...), their updates, and adding one. */
export default async function TradesCard({ db, eng, e, notice, error }: { db: Db; eng: Engineer; e: Enquiry; notice?: string; error?: string }) {
  const [guests, updates] = await Promise.all([listGuests(db, eng.id, e.id), listUpdates(db, eng.id, e.id)]);
  const now = new Date();
  const lastBy = (gid: string) => updates.filter((u) => u.guestId === gid).at(-1)?.at ?? null;
  return (
    <section id="trades" className="mt-4 rounded-[12px] bg-white px-3.5 py-3" data-testid="trades-card">
      <h2 className="text-[19px] font-bold">Trades on this job</h2>
      {notice && <p role="status" className="mt-2 rounded-[10px] bg-go/10 px-3 py-2 font-bold text-go" data-testid="trades-notice">{notice}</p>}
      {error && <p role="alert" className="mt-2 rounded-[10px] bg-alarm-soft px-3 py-2 font-bold text-alarm">{error}</p>}
      {guests.length === 0 ? (
        <p className="mt-1 text-[15px] text-dim">Need a builder or sparky on this job? Add them and they get a private link to just this job – no customer number, no account.</p>
      ) : (
        <ul className="mt-2 space-y-2.5">
          {guests.map((g) => (
            <li key={g.id} className="rounded-[12px] border-2 border-steel p-3" data-testid="trade-row">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-bold">{g.name} <span className="font-normal text-dim">· {g.trade}</span></p>
                <p className={`text-[15px] font-bold ${g.doneAt ? 'text-go' : 'text-dim'}`} data-testid="trade-status">{guestStatus(g, lastBy(g.id), now)}</p>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <CopyToGasApp text={guestLink(g.token)} label="Copy link" app="a text or WhatsApp" />
                <form action={removeGuestAction.bind(null, e.id, g.id)}><button className="min-h-[52px] w-full rounded-[12px] border-2 border-steel font-bold text-alarm">Remove</button></form>
              </div>
            </li>
          ))}
        </ul>
      )}

      {updates.length > 0 && (
        <ul className="mt-3 space-y-2" data-testid="job-updates">
          {updates.map((u) => (
            <li key={u.id} className="border-l-4 border-steel pl-3">
              <p className="text-sm text-dim"><b className="text-van">{u.who}</b> · {whenLabel(u.at)}</p>
              {u.text && <p className="whitespace-pre-wrap text-[15.5px]">{u.text}</p>}
              {u.photoKeys.length > 0 && (
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {u.photoKeys.map((k) => <a key={k} href={`/api/files/${k}`} target="_blank"><img src={`/api/files/${k}`} alt="Update photo" className="aspect-square w-full rounded-[10px] object-cover" /></a>)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {guests.length > 0 && (
        <form action={postTradesUpdateAction.bind(null, e.id)} className="mt-3 space-y-2">
          <label className={label}>Message the trades
            <textarea name="text" rows={2} maxLength={2000} placeholder="e.g. Gas capped, safe to work" className={`${field} py-2`} />
          </label>
          <label className="block rounded-[12px] border-2 border-dashed border-steel p-2.5 text-center font-bold">📷 Add photos
            <input name="photos" type="file" accept="image/*" multiple className="mt-1.5 block w-full text-sm font-normal" />
          </label>
          <button className="min-h-12 w-full rounded-[12px] bg-van font-bold text-white">Send to the trades</button>
        </form>
      )}

      {guests.length < 5 && (
        <details className="mt-3" open={guests.length === 0 && !!error}>
          <summary className="flex min-h-12 cursor-pointer items-center justify-center rounded-[12px] border-2 border-van font-bold text-van">Add a trade</summary>
          <form action={inviteGuestAction.bind(null, e.id)} className="mt-3 space-y-3">
            <label className={label}>Their name<input name="name" required maxLength={80} autoComplete="off" className={field} /></label>
            <fieldset>
              <legend className={label}>Trade</legend>
              <div className="mt-1 flex flex-wrap gap-2">
                {TRADES.map((t, i) => (
                  <label key={t} className="relative">
                    <input type="radio" name="trade" value={t} defaultChecked={i === 0} className="peer sr-only" />
                    <span className="flex min-h-11 items-center rounded-full border-2 border-steel px-3.5 font-bold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2">{t}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className={label}>Their mobile<input name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="07…" className={field} /></label>
            <label className={label}>Note for them<textarea name="note" rows={2} maxLength={1000} placeholder="e.g. Make good the flue hole" className={`${field} py-2`} /></label>
            {e.photoKeys.length > 0 && (
              <fieldset>
                <legend className={label}>Photos to share</legend>
                <div className="mt-1 grid grid-cols-3 gap-2">
                  {e.photoKeys.map((k) => (
                    <label key={k} className="relative block">
                      <img src={`/api/files/${k}`} alt="Job photo" className="aspect-square w-full rounded-[10px] object-cover" />
                      <input type="checkbox" name="photo" value={k} className="absolute top-1.5 left-1.5 size-6" aria-label="Share this photo" />
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="flex min-h-12 items-center gap-3 font-bold"><input type="checkbox" name="showAll" className="size-6" />Let them see other trades’ updates</label>
            <p className="text-sm text-dim">They’ll see the street and postcode, your note, the photos you tick and what the job is – never the customer’s number.</p>
            <button className="min-h-[52px] w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Add and text them the link</button>
          </form>
        </details>
      )}
    </section>
  );
}
