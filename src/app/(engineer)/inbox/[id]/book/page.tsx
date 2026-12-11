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

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Book it' };

const whoRow = 'flex min-h-[52px] items-center rounded-[12px] border-2 border-transparent bg-white px-4 py-2 peer-checked:border-van peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
const box = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';

export default async function BookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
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

        <fieldset>
          <legend className="pt-3.5 pb-2 font-cond text-[22px] font-semibold">Which day?</legend>
          <div className="grid grid-cols-4 gap-2">
            {days.map((d, i) => {
              const [wd, num, mon] = d.label.split(' ');
              const weekend = wd === 'Sat' || wd === 'Sun';
              return (
                <label key={d.value} className="block">
                  <input type="radio" name="date" value={d.value} defaultChecked={current ? current.bookedDate === d.value : false} className="peer sr-only" />
                  <span className="sr-only">{i === 0 ? `Today, ${d.label}` : d.label}</span>
                  <span aria-hidden className={`flex h-16 flex-col items-center justify-center rounded-[12px] border-2 border-transparent peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold ${weekend ? 'bg-[#e6eaeb]' : 'bg-white'}`}>
                    <span className="text-sm opacity-75">{i === 0 ? 'Today' : wd}</span>
                    <span className="font-cond text-[28px] leading-none font-bold">{num}{(i === 0 || num === '1') && <span className="ml-0.5 font-app text-xs font-normal">{mon}</span>}</span>
                  </span>
                </label>
              );
            })}
          </div>
          <label className="mt-2 flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4">
            <span className="text-lg font-bold">Later date</span>
            <input type="date" name="laterDate" min={range.first} max={range.last} defaultValue={currentIsLater ? current!.bookedDate : ''} className="min-h-11 rounded-[10px] border-2 border-steel bg-white px-2 text-base" />
          </label>
        </fieldset>

        <fieldset>
          <legend className="pt-3.5 pb-2 font-cond text-[22px] font-semibold">What time?</legend>
          {lengthNote && <p className="pb-2 text-[15px] text-dim">An install takes {lengthNote}, so All day is picked for you.</p>}
          <div className="grid gap-2">
            {BOOKING_SLOTS.map((s) => {
              const [name, hours] = s === 'exact' ? ['Exact time', 'pick below'] : [SLOT_HOURS[s].label.replace(/ \S+$/, ''), SLOT_HOURS[s].label.split(' ').pop()];
              return (
                <label key={s} className="block">
                  <input type="radio" name="slot" value={s} required defaultChecked={preSlot === s} className="peer sr-only" />
                  <span className="flex h-[52px] items-center justify-between rounded-[12px] border-2 border-transparent bg-white px-4 peer-checked:border-van peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold">
                    <span className="text-lg font-bold">{name}</span> <span className="font-cond text-[22px] font-semibold text-dim">{hours}</span>
                  </span>
                </label>
              );
            })}
          </div>
          <label className="mt-2 block">
            <span className="text-[15px] text-dim">Start time, if you picked an exact time</span>
            <select name="time" defaultValue={current?.exactTime ?? '09:00'} className="mt-1 min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-lg">
              {exactTimeOptions().map((t) => <option key={t} value={t}>{formatHour(t)}</option>)}
            </select>
          </label>
        </fieldset>

        <div className="pt-3">
          <BookSummary template={template} who={who} timeLabels={timeLabels} changing={!!current} />
        </div>
      </form>
    </main>
  );
}
