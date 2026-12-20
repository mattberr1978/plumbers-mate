import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { BOOKING_SLOTS, SLOT_HOURS, bookingDays, bookingRange, dayLabel, exactTimeOptions } from '@/domain/booking';
import { formatPhone } from '@/domain/customer';
import { CONTACT_WAYS, JOB_KINDS, kindLength } from '@/domain/new-job';
import { formatHour, systemClock } from '@/domain/time';
import { billingAddress, getCustomer, listProperties, pickList, propertyAddress, tidyPostcode } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { bookedTimes } from '@/server/new-job';
import { surveysOn } from '@/server/surveys';
import { requireEngineer } from '@/server/session';
import { render } from '@/server/templates';
import { AddressBoxes } from '@/components/address-boxes';
import { CustomerSearchBox } from '@/components/inbox/customer-search';
import { Highlight } from '@/components/inbox/highlight';
import { AppHeader } from '@/components/inbox/tabs';
import { newJobAction } from '../actions';
import WhenHelper from './when-helper';
import WhereList from './where-list';
import DayJobs from '../../[id]/book/day-jobs';
import { jobsByDate } from '@/server/suggest';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New job' };

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';
const h2 = 'pt-4 pb-1.5 font-cond text-[21px] font-semibold';
const chip = 'flex min-h-[52px] items-center justify-center rounded-[12px] border-2 border-transparent bg-white px-3 text-center font-bold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
const chipSm = 'px-1 text-[14px] leading-tight';
const row = 'flex min-h-[52px] items-center rounded-[12px] border-2 border-transparent bg-white px-4 peer-checked:border-van peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';

/** Hide the job's own address until it's needed, and the times when "Not booked yet" is picked. */
const css = [
  'form:has(input[name="same"]:checked) [data-job-address]{display:none}',
  'form:has(input[name="where"]):not(:has(input[name="where"][value="new"]:checked)) [data-job-address]{display:none}',
  'form:has(input[name="day"][value="later"]:checked) [data-when-time]{display:none}',
  // UX2: the times (and the text tick) appear once a day is picked; the date box only for "Pick a date".
  'form:not(:has(input[name="day"]:checked)) [data-when-time]{display:none}',
  'form:not(:has(input[name="day"][value="pick"]:checked)) [data-pick-date]{display:none}',
].join('');

/**
 * J2 "Add a job yourself": work that came in outside the app (a call he answered, a WhatsApp, a neighbour at the door).
 * One page, top to bottom: Who? Where? What? When? How did they get in touch? Notes. Save.
 */
export default async function NewJobPage({ searchParams }: { searchParams: Promise<{ q?: string; customer?: string; error?: string; from?: string; date?: string; new?: string }> }) {
  const { q, customer, error, from, date, new: isNew } = await searchParams;
  // N4: "+ Add a job" on a day page picks that day.
  const pickedDay = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  // From a day: who it's for is picked first (inbox job, customer or new) on the day's Add a job page.
  if (pickedDay && !customer && !isNew && !error) redirect(`/inbox/jobs/day/${pickedDay}/add`);
  const eng = await requireEngineer();
  const db = await getDb();
  const customersOn = isFeatureOn(eng, 'paperwork');
  const bookOn = isFeatureOn(eng, 'bookIt');
  const finder = isFeatureOn(eng, 'addressFinder');
  const c = customersOn && customer ? await getCustomer(db, eng.id, customer) : null;
  const props = c ? await listProperties(db, eng.id, c.id) : [];
  const sameIsAProperty = c && props.some((x) => x.address.trim().toLowerCase() === c.billingAddress?.trim().toLowerCase() && tidyPostcode(x.postcode) === tidyPostcode(c.billingPostcode));
  const offerSame = !!c?.billingAddress?.trim() && !sameIsAProperty;
  const matches = customersOn && !c ? (await pickList(db, eng.id, q)).slice(0, q?.trim() ? 8 : 3) : [];
  const now = systemClock.now();
  const [today, tomorrow] = bookingDays(now, 2);
  const range = bookingRange(now);
  const booked = bookOn ? await bookedTimes(db, eng, systemClock) : [];
  const dayJobs = bookOn ? await jobsByDate(db, eng, systemClock) : {};
  const back = pickedDay ? { href: `/inbox/jobs/day/${pickedDay}/add`, label: 'Add a job' } : from === 'inbox' ? { href: '/inbox', label: 'Inbox' } : { href: '/inbox/jobs', label: 'Jobs' };
  const keep: Record<string, string> = from ? { from } : {};
  const dayName = pickedDay ? (pickedDay === today.value ? 'Today' : pickedDay === tomorrow.value ? 'Tomorrow' : dayLabel(pickedDay)) : null;
  const typedName = q?.trim() && !/\d/.test(q) ? q.trim() : '';
  const typedPhone = q?.trim() && /^[\d\s+()-]+$/.test(q.trim()) ? q.trim() : '';
  const confirmText = render(eng, 'bookingConfirm', { day: '[day]', slot: '[time]' });

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-32">
      <AppHeader title={dayName ? `New job · ${dayName}` : 'New job'} sub={dayName ? undefined : 'Work that didn’t come through the app'} back={back} />
      <style>{css}</style>
      <div className="px-[18px]">
        {error && <p role="alert" className="mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}
        {!pickedDay && surveysOn(eng) && <Link href="/inbox/surveys" className="mt-3 flex min-h-12 items-center font-bold text-van underline" data-testid="from-survey">From a survey or works order →</Link>}

        <h2 className={h2} id="who">1. Who?</h2>
        {c ? (
          <div className="flex items-center justify-between gap-3 rounded-[12px] border-2 border-van bg-white px-4 py-3" data-testid="picked-customer">
            <span className="min-w-0"><b className="block truncate text-[18px]">{c.name}</b>{c.phone && <span className="text-dim">{formatPhone(c.phone)}</span>}</span>
            <Link href={`/inbox/jobs/new${from ? `?from=${from}` : ''}`} className="flex min-h-11 items-center font-bold text-van underline">Change</Link>
          </div>
        ) : customersOn && !pickedDay ? (
          <>
            <CustomerSearchBox q={q} keep={keep} placeholder="Search your customers" />
            {matches.length > 0 && (
              <ul className="mt-2 space-y-2" data-testid="pick-customer">
                {matches.map(({ customer: x, properties }) => (
                  <li key={x.id}>
                    <Link href={`/inbox/jobs/new?customer=${x.id}${from ? `&from=${from}` : ''}`} className="block rounded-[12px] bg-white px-4 py-3">
                      <b className="text-[17px]"><Highlight text={x.name} q={q} /></b>
                      {properties[0] && <span className="block truncate text-dim">{propertyAddress(properties[0])}{properties.length > 1 ? ` and ${properties.length - 1} more` : ''}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {q?.trim() && matches.length === 0 && <p className="mt-2 text-dim">No one called <b>{q.trim()}</b> – add them below.</p>}
          </>
        ) : null}
      </div>

      <form action={newJobAction} className="px-[18px]">
        {from && <input type="hidden" name="from" value={from} />}
        {c ? <input type="hidden" name="customerId" value={c.id} /> : (
          <div className="mt-3 space-y-3 rounded-[12px] bg-white p-4" data-testid="new-customer">
            {customersOn && !pickedDay && <p className="font-bold">{q?.trim() ? 'Not found? New customer:' : 'Or a new customer:'}</p>}
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="font-semibold">First name</span><input name="firstName" required defaultValue={typedName.split(/\s+/)[0] ?? ''} autoComplete="off" className={input} /></label>
              <label className="block"><span className="font-semibold">Surname (optional)</span><input name="surname" defaultValue={typedName.split(/\s+/).slice(1).join(' ')} autoComplete="off" className={input} /></label>
            </div>
            <label className="block"><span className="font-semibold">Mobile</span><input name="phone" inputMode="tel" defaultValue={typedPhone} autoComplete="off" className={input} /></label>
          </div>
        )}

        <h2 className={h2}>2. Where?</h2>
        {c ? (
          <WhereList one={props.length === 1 && !offerSame ? propertyAddress(props[0]) : null}>
            {props.map((x, i) => (
              <label key={x.id} className="block">
                <input type="radio" name="where" value={x.id} defaultChecked={i === 0} className="peer sr-only" />
                <span className={row}><span className="font-bold">{propertyAddress(x)}</span></span>
              </label>
            ))}
            {offerSame && (
              <label className="block">
                <input type="radio" name="where" value="same" defaultChecked={props.length === 0} className="peer sr-only" />
                <span className={row}><span><b>Same as their address</b><span className="block text-dim">{billingAddress(c)}</span></span></span>
              </label>
            )}
            <label className="block">
              <input type="radio" name="where" value="new" defaultChecked={props.length === 0 && !offerSame} className="peer sr-only" />
              <span className={row}><span className="font-bold">Somewhere else</span></span>
            </label>
          </WhereList>
        ) : (
          <div className="space-y-3 rounded-[12px] bg-white p-4">
            <AddressBoxes prefix="bill_" legend="Their address (optional)" finder={finder} fold />
            <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="same" value="yes" defaultChecked className="size-6 accent-van" /><span className="font-semibold">The job is at this address</span></label>
          </div>
        )}
        <div data-job-address className="mt-2 rounded-[12px] bg-white p-4">
          <AddressBoxes prefix="job_" legend="Where’s the job?" finder={finder} fold />
        </div>

        <fieldset>
          <legend className={h2}>3. What?</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {JOB_KINDS.map((k) => (
              <label key={k.value} className="block">
                <input type="radio" name="kind" value={k.value} required className="peer sr-only" />
                <span className={`${chip} min-h-[56px] flex-col px-1.5 text-[15px] leading-tight`}>{k.label}<span className="text-[12.5px] font-normal opacity-75">{kindLength(k)}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className={h2}>4. When?</legend>
          {pickedDay && bookOn ? (
            <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4" data-testid="when-day">
              <input type="radio" name="day" value="pick" defaultChecked className="sr-only" tabIndex={-1} aria-hidden />
              <b className="text-[18px]">{dayName}</b>
              <Link href={`/inbox/jobs/new?${new URLSearchParams({ ...(customer ? { customer } : {}), ...(from ? { from } : {}) })}`} className="font-bold text-van underline">Another day</Link>
            </div>
          ) : (
          <div className={bookOn ? 'grid grid-cols-4 gap-1.5' : 'grid grid-cols-1 gap-2'}>
              {bookOn && (
                <>
                  <label className="block"><input type="radio" name="day" value={today.value} required className="peer sr-only" /><span className={`${chip} ${chipSm}`}>Today</span></label>
                  <label className="block"><input type="radio" name="day" value={tomorrow.value} required className="peer sr-only" /><span className={`${chip} ${chipSm}`}>Tomorrow</span></label>
                  <label className="block"><input type="radio" name="day" value="pick" required defaultChecked={!!pickedDay} className="peer sr-only" /><span className={`${chip} ${chipSm}`}>Pick a date</span></label>
                </>
              )}
              <label className="block"><input type="radio" name="day" value="later" required defaultChecked={!bookOn} className="peer sr-only" /><span className={`${chip} ${bookOn ? chipSm : ''}`}>Not booked yet</span></label>
            </div>
          )}
          {bookOn && (
            <div data-when-time>
              <label data-pick-date className={`mt-2 min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4 ${pickedDay ? 'hidden' : 'flex'}`}>
                <span className="font-bold">Date</span>
                <input type="date" name="pickDate" defaultValue={pickedDay ?? undefined} min={range.first} max={range.last} aria-label="Pick a date" className="min-h-11 rounded-[10px] border-2 border-steel bg-white px-2 text-base" />
              </label>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {BOOKING_SLOTS.filter((s) => s !== 'exact').map((s) => (
                  <label key={s} className="block">
                    <input type="radio" name="slot" value={s} className="peer sr-only" />
                    <span className={`${chip} flex-col px-1 text-[14px] leading-tight`}>{SLOT_HOURS[s].label.replace(/ \S+$/, '')}{' '}<span className="text-[12.5px] font-normal opacity-75">{SLOT_HOURS[s].label.split(' ').pop()}</span></span>
                  </label>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <label className="block flex-1"><input type="radio" name="slot" value="exact" className="peer sr-only" /><span className={chip}>At a time</span></label>
                <select name="time" defaultValue="09:00" aria-label="Start time" className="min-h-[52px] flex-1 rounded-[12px] border-2 border-steel bg-white px-3 text-lg">
                  {exactTimeOptions().map((t) => <option key={t} value={t}>{formatHour(t)}</option>)}
                </select>
              </div>
            </div>
          )}
          {bookOn && <DayJobs jobs={dayJobs} labels={{ [today.value]: `today, ${today.label}`, [tomorrow.value]: `tomorrow, ${tomorrow.label}` }} fields="newJob" />}
          <WhenHelper booked={booked} workdays={eng.settings.workdays}>
            {bookOn && (
              <label data-when-time className="flex min-h-11 items-center gap-3 pb-2"><input type="checkbox" name="textThem" value="yes" className="size-6 accent-van" /><span className="font-semibold" title={confirmText}>Text them a confirmation</span></label>
            )}
          </WhenHelper>
        </fieldset>

        <details className="mt-4 rounded-[12px] bg-white px-4" data-testid="more-details">
          <summary className="flex min-h-[52px] cursor-pointer items-center justify-between font-bold">How they got in touch, notes <span className="font-normal text-dim">optional ›</span></summary>
          <div className="pb-4">
        <fieldset>
          <legend className="pb-1.5 font-semibold">How did they get in touch?</legend>
          <div className="grid grid-cols-3 gap-2">
            {CONTACT_WAYS.map((w) => (
              <label key={w.value} className="block"><input type="radio" name="contact" value={w.value} className="peer sr-only" /><span className={`${chip} text-[15px]`}>{w.label}</span></label>
            ))}
          </div>
        </fieldset>

        <label className="block">
          <span className="block pt-3 pb-1.5 font-semibold">Notes</span>
          <textarea name="notes" rows={3} className="w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-base" />
        </label>
          </div>
        </details>

      </form>
    </main>
  );
}
