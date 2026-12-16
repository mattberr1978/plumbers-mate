import { notFound } from 'next/navigation';
import { formatPhone } from '@/domain/customer';
import { getDb } from '@/db/client';
import { BOOKING_SLOTS, SLOT_HOURS, defaultSlot, installLengthNote, bookingDays, bookingRange, exactTimeOptions } from '@/domain/booking';
import { formatHour } from '@/domain/time';
import { activeBooking } from '@/server/bookings';
import { bookingWho } from '@/server/book-customer';
import { billingAddress } from '@/server/customers';
import { AddressBoxes } from '@/components/address-boxes';
import Link from 'next/link';
import { getEnquiry } from '@/server/enquiries';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { bookAction } from '../../actions';
import { render } from '@/server/templates';
import { AppHeader } from '@/components/inbox/tabs';
import BookSummary from './book-summary';
import DayJobs from './day-jobs';
import { jobsByDate, slotsByDay } from '@/server/suggest';
import { getProviders } from '@/providers';
import { bookingWindow as windowOf } from '@/domain/booking';
import { systemClock } from '@/domain/time';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Book it' };

const whoRow = 'flex min-h-[52px] items-center rounded-[12px] border-2 border-transparent bg-white px-4 py-2 peer-checked:border-van peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
const box = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';

export default async function BookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; pick?: string; at?: string }> }) {
  const { id } = await params;
  const { error, pick, at } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'bookIt')) notFound();
  const db = await getDb();
  const e = await getEnquiry(db, eng.id, id);
  if (!e) notFound();
  const current = await activeBooking(db, eng.id, id);
  const days = bookingDays(new Date());
  const range = bookingRange(new Date());
  const currentIsLater = !!current && !days.some((d) => d.value === current.bookedDate);
  const who = e.customerName ?? (e.customerPhone ? formatPhone(e.customerPhone) : 'this customer');
  const canText = e.phoneKind === 'mobile' && !!e.customerPhone;

  const timeLabels = Object.fromEntries(exactTimeOptions().map((t) => [t, formatHour(t)]));
  const preSlot = current?.slot ?? defaultSlot(e.jobType);
  const lengthNote = installLengthNote(e.jobType);
  // BS: what's already on each day, and the best few slots by driving.
  const jobs = await jobsByDate(db, eng, systemClock, id);
  const { start: ws, end: we } = windowOf(days[0].value, 'exact', e.jobType, '09:00');
  const fits = await slotsByDay(db, getProviders(db), eng, { postcode: e.postcode, length: Math.round((we.getTime() - ws.getTime()) / 60000), except: id }, systemClock);
  const suggestions = fits.top.slice(0, 3);
  // Days the job can't be suggested on (weekends, away…) shouldn't say "no gap": only the 14 tiles that are working days get a verdict.
  const canSuggest = Math.round((we.getTime() - ws.getTime()) / 60000) < 300;
  const picked = pick && /^\d{4}-\d{2}-\d{2}$/.test(pick) ? pick : null;
  const pickedTime = at && /^\d{2}:\d{2}$/.test(at) ? at : null;
  const pickedTile = picked && days.some((d) => d.value === picked);
  const dayLabels = Object.fromEntries(days.map((d, i) => [d.value, i === 0 ? `today, ${d.label}` : d.label]));
  const template = canText ? render(eng, 'bookingConfirm') : null;
  const { saved, match, prefill } = await bookingWho(db, eng, id);
  const askWho = !saved && !!prefill;
  const finder = isFeatureOn(eng, 'addressFinder');

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-32">
      <AppHeader title={current ? 'Change booking' : 'Book it'} sub={current ? `for ${who}` : `Book ${who} in`} back={{ href: `/inbox/${id}`, label: who }} />
      <form action={bookAction.bind(null, id)} className="space-y-1 px-[18px]">
        {error && <p role="alert" className="mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}

        {saved && (
          <Link href={`/inbox/customers/${saved.id}`} className="mt-3 flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4 py-2" data-testid="book-customer">
            <span className="min-w-0"><b className="block truncate">{saved.name}</b>{billingAddress(saved) && <span className="block truncate text-dim">{billingAddress(saved)}</span>}</span>
            <span className="text-dim">›</span>
          </Link>
        )}
        {askWho && (
          <fieldset data-testid="book-who">
            <style>{'form:not(:has(input[name="who"][value="new"]:checked)) [data-new-customer]{display:none}'}</style>
            <legend className="pt-3.5 pb-2 font-cond text-[22px] font-semibold">Who for?</legend>
            <div className="grid gap-2">
              {match && (
                <label className="block">
                  <input type="radio" name="who" value={`use:${match.id}`} defaultChecked className="peer sr-only" />
                  <span className={whoRow}><span className="min-w-0"><b className="block">{match.name}</b><span className="block truncate text-sm text-dim">Saved customer{billingAddress(match) ? ` · ${billingAddress(match)}` : ''}</span></span></span>
                </label>
              )}
              <label className="block">
                <input type="radio" name="who" value="new" defaultChecked={!match && !!prefill!.firstName} className="peer sr-only" />
                <span className={whoRow}><b>{match ? 'Someone else – new customer' : 'Save as a new customer'}</b></span>
              </label>
              <label className="block">
                <input type="radio" name="who" value="skip" defaultChecked={!match && !prefill!.firstName} className="peer sr-only" />
                <span className={whoRow}><span className="text-dim">Just book it – don’t save them</span></span>
              </label>
            </div>
            <div data-new-customer className="mt-2 space-y-3 rounded-[12px] bg-white p-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><span className="font-semibold">First name</span><input name="firstName" defaultValue={prefill!.firstName} autoComplete="off" className={box} /></label>
                <label className="block"><span className="font-semibold">Surname</span><input name="surname" defaultValue={prefill!.surname} autoComplete="off" className={box} /></label>
              </div>
              <label className="block"><span className="font-semibold">Mobile</span><input name="phone" inputMode="tel" defaultValue={prefill!.phone} autoComplete="off" className={box} /></label>
              <AddressBoxes prefix="bill_" legend="Their address" finder={finder} value={{ line1: prefill!.line1, town: prefill!.town, postcode: prefill!.postcode }} />
            </div>
          </fieldset>
        )}

        {suggestions.length > 0 && !(picked && !pickedTime) && (
          <section aria-labelledby="best" className="pt-3" data-testid="suggestions">
            <h2 id="best" className="pb-1.5 font-cond text-[21px] font-semibold">Best fits{e.postcode ? ` for ${e.postcode}` : ''}</h2>
            <ul className="space-y-1.5">
              {suggestions.map((sg) => (
                <li key={sg.date}>
                  <a href={`/inbox/${id}/book?pick=${sg.date}&at=${sg.time}`} className={`block rounded-[12px] border-2 bg-white px-3.5 py-1.5 ${picked === sg.date && pickedTime === sg.time ? 'border-van' : 'border-steel'}`} data-testid="suggestion">
                    <b className="block font-cond text-[19px] leading-tight">{sg.label}, {sg.timeLabel}</b>
                    <span className="block truncate text-[14px] text-dim">
                      {sg.jobsThatDay === 0 ? 'Nothing else booked that day' : sg.after && sg.before ? `Between ${sg.after} and ${sg.before}` : sg.after ? `After ${sg.after}` : `Before ${sg.before}`}
                      {sg.extra !== null && sg.jobsThatDay > 0 ? (sg.extra <= 2 ? ' · on your way – hardly any extra driving' : ` · about +${sg.extra} min extra driving`) : ''}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="pt-1 text-[13.5px] text-dim">{e.postcode ? 'Least extra driving first. Times are estimates.' : 'No postcode yet, so these just fill the first gaps.'}</p>
          </section>
        )}

        <fieldset>
          <legend className="pt-3 pb-1.5 font-cond text-[21px] font-semibold">Which day?</legend>
          <div className="grid grid-cols-7 gap-1">
            {days.map((d, i) => {
              const [wd, num, mon] = d.label.split(' ');
              const weekend = wd === 'Sat' || wd === 'Sun';
              return (
                <label key={d.value} className="block">
                  <input type="radio" name="date" value={d.value} defaultChecked={picked ? picked === d.value : current ? current.bookedDate === d.value : false} className="peer sr-only" />
                  <span className="sr-only">{i === 0 ? `Today, ${d.label}` : d.label}</span>
                  <span aria-hidden className={`flex h-14 flex-col items-center justify-center rounded-[10px] border-2 border-transparent peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold ${weekend ? 'bg-[#e6eaeb]' : 'bg-white'}`}>
                    <span className="text-[12px] opacity-75">{i === 0 ? 'Today' : wd}</span>
                    <span className="font-cond text-[22px] leading-none font-bold">{num}</span>
                    {(i === 0 || num === '1') && <span className="text-[10px] leading-none opacity-75">{mon}</span>}
                  </span>
                </label>
              );
            })}
          </div>
          <label className="mt-2 flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4">
            <span className="text-lg font-bold">Later date</span>
            <input type="date" name="laterDate" min={range.first} max={range.last} defaultValue={picked && !pickedTile ? picked : currentIsLater ? current!.bookedDate : ''} className="min-h-11 rounded-[10px] border-2 border-steel bg-white px-2 text-base" />
          </label>
          <DayJobs jobs={jobs} labels={dayLabels} best={fits.byDate} canSuggest={canSuggest} />
        </fieldset>

        <fieldset>
          <legend className="pt-3 pb-1.5 font-cond text-[21px] font-semibold">What time?</legend>
          {lengthNote && <p className="pb-1.5 text-[15px] text-dim">An install takes {lengthNote}, so All day is picked for you.</p>}
          <div className="grid grid-cols-2 gap-1.5">
            {BOOKING_SLOTS.filter((s) => s !== 'exact').map((s) => (
              <label key={s} className="block">
                <input type="radio" name="slot" value={s} required defaultChecked={pickedTime ? false : preSlot === s} className="peer sr-only" />
                <span className="flex min-h-[50px] flex-col justify-center rounded-[12px] border-2 border-transparent bg-white px-3 leading-tight peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold">
                  <b>{SLOT_HOURS[s].label.replace(/ \S+$/, '')}</b>{' '}<span className="text-[14px] opacity-75">{SLOT_HOURS[s].label.split(' ').pop()}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <label className="block flex-1">
              <input type="radio" name="slot" value="exact" required defaultChecked={pickedTime ? true : preSlot === 'exact'} className="peer sr-only" />
              <span className="flex min-h-[50px] items-center rounded-[12px] border-2 border-transparent bg-white px-3 font-bold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold">Exact time</span>
            </label>
            <select name="time" aria-label="Start time" defaultValue={pickedTime ?? current?.exactTime ?? '09:00'} className="min-h-[50px] flex-1 rounded-[12px] border-2 border-steel bg-white px-3 text-lg">
              {exactTimeOptions().map((t) => <option key={t} value={t}>{formatHour(t)}</option>)}
            </select>
          </div>
        </fieldset>

        <div className="pt-3">
          <BookSummary template={template} who={who} timeLabels={timeLabels} changing={!!current} />
        </div>
      </form>
    </main>
  );
}
