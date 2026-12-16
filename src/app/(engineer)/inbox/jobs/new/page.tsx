import Link from 'next/link';
import { getDb } from '@/db/client';
import { BOOKING_SLOTS, SLOT_HOURS, bookingDays, bookingRange, exactTimeOptions } from '@/domain/booking';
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
import DayJobs from '../../[id]/book/day-jobs';
import { jobsByDate } from '@/server/suggest';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New job' };

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';
const h2 = 'pt-5 pb-2 font-cond text-[22px] font-semibold';
const chip = 'flex min-h-[52px] items-center justify-center rounded-[12px] border-2 border-transparent bg-white px-3 text-center font-bold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
const row = 'flex min-h-[52px] items-center rounded-[12px] border-2 border-transparent bg-white px-4 peer-checked:border-van peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';

/** Hide the job's own address until it's needed, and the times when "Not booked yet" is picked. */
const css = [
  'form:has(input[name="same"]:checked) [data-job-address]{display:none}',
  'form:has(input[name="where"]):not(:has(input[name="where"][value="new"]:checked)) [data-job-address]{display:none}',
  'form:has(input[name="day"][value="later"]:checked) [data-when-time]{display:none}',
].join('');

/**
 * J2 "Add a job yourself": work that came in outside the app (a call he answered, a WhatsApp, a neighbour at the door).
 * One page, top to bottom: Who? Where? What? When? How did they get in touch? Notes. Save.
 */
export default async function NewJobPage({ searchParams }: { searchParams: Promise<{ q?: string; customer?: string; error?: string; from?: string; date?: string }> }) {
  const { q, customer, error, from, date } = await searchParams;
  // N4: "+ Add a job" on a day page picks that day.
  const pickedDay = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  const eng = await requireEngineer();
  const db = await getDb();
  const customersOn = isFeatureOn(eng, 'paperwork');
  const bookOn = isFeatureOn(eng, 'bookIt');
  const finder = isFeatureOn(eng, 'addressFinder');
  const c = customersOn && customer ? await getCustomer(db, eng.id, customer) : null;
  const props = c ? await listProperties(db, eng.id, c.id) : [];
  const sameIsAProperty = c && props.some((x) => x.address.trim().toLowerCase() === c.billingAddress?.trim().toLowerCase() && tidyPostcode(x.postcode) === tidyPostcode(c.billingPostcode));
  const offerSame = !!c?.billingAddress?.trim() && !sameIsAProperty;
  const matches = customersOn && !c ? (await pickList(db, eng.id, q)).slice(0, q?.trim() ? 8 : 5) : [];
  const now = systemClock.now();
  const [today, tomorrow] = bookingDays(now, 2);
  const range = bookingRange(now);
  const booked = bookOn ? await bookedTimes(db, eng, systemClock) : [];
  const dayJobs = bookOn ? await jobsByDate(db, eng, systemClock) : {};
  const back = from === 'inbox' ? { href: '/inbox', label: 'Inbox' } : { href: '/inbox/jobs', label: 'Jobs' };
  const keep: Record<string, string> = from ? { from } : {};
  const typedName = q?.trim() && !/\d/.test(q) ? q.trim() : '';
  const typedPhone = q?.trim() && /^[\d\s+()-]+$/.test(q.trim()) ? q.trim() : '';
  const confirmText = render(eng, 'bookingConfirm', { day: '[day]', slot: '[time]' });

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-32">
      <AppHeader title="New job" sub="Work that didn’t come through the app" back={back} />
      <style>{css}</style>
      <div className="px-[18px]">
        {error && <p role="alert" className="mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}
        {surveysOn(eng) && <Link href="/inbox/surveys" className="mt-3 flex min-h-12 items-center font-bold text-van underline" data-testid="from-survey">From a survey or works order →</Link>}

        <h2 className={h2} id="who">1. Who?</h2>
        {c ? (
          <div className="flex items-center justify-between gap-3 rounded-[12px] border-2 border-van bg-white px-4 py-3" data-testid="picked-customer">
            <span className="min-w-0"><b className="block truncate text-[18px]">{c.name}</b>{c.phone && <span className="text-dim">{formatPhone(c.phone)}</span>}</span>
            <Link href={`/inbox/jobs/new${from ? `?from=${from}` : ''}`} className="flex min-h-11 items-center font-bold text-van underline">Change</Link>
          </div>
        ) : customersOn ? (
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
            {customersOn && <p className="font-bold">{q?.trim() ? 'Not found? New customer:' : 'Or a new customer:'}</p>}
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="font-semibold">First name</span><input name="firstName" required defaultValue={typedName.split(/\s+/)[0] ?? ''} autoComplete="off" className={input} /></label>
              <label className="block"><span className="font-semibold">Surname (optional)</span><input name="surname" defaultValue={typedName.split(/\s+/).slice(1).join(' ')} autoComplete="off" className={input} /></label>
            </div>
            <label className="block"><span className="font-semibold">Mobile</span><input name="phone" inputMode="tel" defaultValue={typedPhone} autoComplete="off" className={input} /></label>
          </div>
        )}

        <h2 className={h2}>2. Where?</h2>
        {c ? (
          <div className="grid gap-2" data-testid="pick-where">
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
          </div>
        ) : (
          <div className="space-y-3 rounded-[12px] bg-white p-4">
            <AddressBoxes prefix="bill_" legend="Their address (optional)" finder={finder} />
            <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="same" value="yes" defaultChecked className="size-6 accent-van" /><span className="font-semibold">The job is at this address</span></label>
          </div>
        )}
        <div data-job-address className="mt-2 rounded-[12px] bg-white p-4">
          <AddressBoxes prefix="job_" legend="Where’s the job?" finder={finder} />
        </div>

        <fieldset>
          <legend className={h2}>3. What?</legend>
          <div className="grid grid-cols-2 gap-2">
            {JOB_KINDS.map((k) => (
              <label key={k.value} className="block">
                <input type="radio" name="kind" value={k.value} required className="peer sr-only" />
                <span className={`${chip} flex-col leading-tight`}>{k.label}<span className="text-sm font-normal opacity-75">{kindLength(k)}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className={h2}>4. When?</legend>
          <div className="grid grid-cols-2 gap-2">
            {bookOn && (
              <>
                <label className="block"><input type="radio" name="day" value={today.value} required className="peer sr-only" /><span className={chip}>Today</span></label>
                <label className="block"><input type="radio" name="day" value={tomorrow.value} required className="peer sr-only" /><span className={chip}>Tomorrow</span></label>
                <label className="block"><input type="radio" name="day" value="pick" required defaultChecked={!!pickedDay} className="peer sr-only" /><span className={chip}>Pick a date</span></label>
              </>
            )}
            <label className={bookOn ? 'block' : 'col-span-2 block'}><input type="radio" name="day" value="later" required defaultChecked={!bookOn} className="peer sr-only" /><span className={chip}>Not booked yet</span></label>
          </div>
          {bookOn && (
            <div data-when-time>
              <label className="mt-2 flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4">
                <span className="font-bold">Date</span>
                <input type="date" name="pickDate" defaultValue={pickedDay ?? undefined} min={range.first} max={range.last} aria-label="Pick a date" className="min-h-11 rounded-[10px] border-2 border-steel bg-white px-2 text-base" />
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {BOOKING_SLOTS.filter((s) => s !== 'exact').map((s) => (
                  <label key={s} className="block">
                    <input type="radio" name="slot" value={s} className="peer sr-only" />
                    <span className={`${chip} flex-col leading-tight`}>{SLOT_HOURS[s].label.replace(/ \S+$/, '')}<span className="text-sm font-normal opacity-75">{SLOT_HOURS[s].label.split(' ').pop()}</span></span>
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
          <WhenHelper booked={booked} workdays={eng.settings.workdays} />
        </fieldset>

        <fieldset>
          <legend className={h2}>5. How did they get in touch?</legend>
          <div className="grid grid-cols-3 gap-2">
            {CONTACT_WAYS.map((w) => (
              <label key={w.value} className="block"><input type="radio" name="contact" value={w.value} className="peer sr-only" /><span className={`${chip} text-[15px]`}>{w.label}</span></label>
            ))}
          </div>
        </fieldset>

        <label className="block">
          <span className={`block ${h2}`}>6. Notes <span className="font-app text-base font-normal text-dim">(optional)</span></span>
          <textarea name="notes" rows={3} className="w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-base" />
        </label>

        {bookOn && (
          <div data-when-time className="mt-4 rounded-[12px] bg-white p-4">
            <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="textThem" value="yes" className="size-6 accent-van" /><span className="font-semibold">Text them a confirmation</span></label>
            <p className="text-sm text-dim">Your normal booking text: “{confirmText}” Never sent to people who’ve opted out.</p>
          </div>
        )}
      </form>
    </main>
  );
}
