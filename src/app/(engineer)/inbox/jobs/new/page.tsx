import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { bookingDays, bookingRange, dayLabel } from '@/domain/booking';
import { formatPhone } from '@/domain/customer';
import { CONTACT_WAYS, JOB_KINDS, jobKind, kindLength } from '@/domain/new-job';
import { systemClock } from '@/domain/time';
import { billingAddress, getCustomer, listProperties, pickList, propertyAddress, tidyPostcode } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { todayHomeOn } from '@/server/today';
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
import { jobsByDate, slotsByDay } from '@/server/suggest';
import { getProviders } from '@/providers';
import { FoldRow, Group, Row, StaticRow, plainBtn } from '@/components/ui/grouped';
import { Step, TextSwitch, TimeChips, WeekStrip, chipBase, chipCls } from '../../[id]/book/pieces';
import { dayStart, dayTiles, usualKind } from '../../[id]/book/booking-ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New job' };

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';
const row = 'flex min-h-[52px] items-center rounded-[12px] border-2 border-transparent bg-white px-4 text-van peer-checked:border-van peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';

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
  const back = pickedDay ? { href: `/inbox/jobs/day/${pickedDay}/add`, label: 'Add a job' } : from === 'inbox' ? { href: '/inbox', label: todayHomeOn(eng) ? 'Callers' : 'Inbox' } : { href: '/inbox/jobs', label: 'Jobs' };
  const keep: Record<string, string> = from ? { from } : {};
  const dayName = pickedDay ? (pickedDay === today.value ? 'Today' : pickedDay === tomorrow.value ? 'Tomorrow' : dayLabel(pickedDay)) : null;
  const typedName = q?.trim() && !/\d/.test(q) ? q.trim() : '';
  const typedPhone = q?.trim() && /^[\d\s+()-]+$/.test(q.trim()) ? q.trim() : '';
  const confirmText = render(eng, 'bookingConfirm', { day: '[day]', slot: '[time]' });

  const week = bookingDays(now, 7);
  const tiles = dayTiles(week, dayJobs);
  const usual = usualKind(c?.kind);
  // AP7: for a regular, the least-driving time on a busy day, from where their (first) home is.
  const homePostcode = props[0]?.postcode ?? c?.billingPostcode ?? null;
  const fits = bookOn && c && homePostcode ? await slotsByDay(db, getProviders(db), eng, { postcode: homePostcode, length: jobKind(usual)?.minutes ?? 60 }, systemClock) : null;
  const labels = Object.fromEntries(week.map((d, i) => [d.value, i === 0 ? `today, ${d.label}` : i === 1 ? `tomorrow, ${d.label}` : d.label]));

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-32">
      <AppHeader title={dayName ? `New job · ${dayName}` : 'New job'} sub={dayName ? undefined : 'Work that didn’t come through the app'} back={back} />
      <style>{css}</style>
      {error && <p role="alert" className="mx-4 mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}
      {!pickedDay && surveysOn(eng) && <div className="px-4 pt-2"><Link href="/inbox/surveys" className={plainBtn} data-testid="from-survey">From a survey or works order ›</Link></div>}

      {c ? (
        <Group>
          <StaticRow testId="picked-customer" title={c.name} sub={c.phone ? formatPhone(c.phone) : undefined}
            value={<Link href={`/inbox/jobs/new${from ? `?from=${from}` : ''}`} className={plainBtn}>Change</Link>} />
        </Group>
      ) : customersOn && !pickedDay ? (
        <div className="mx-4 mt-4">
          <CustomerSearchBox q={q} keep={keep} placeholder="Search your customers" />
          {matches.length > 0 && (
            <div className="-mx-4"><Group testId="pick-customer">
              {matches.map(({ customer: x, properties }) => (
                <Row key={x.id} href={`/inbox/jobs/new?customer=${x.id}${from ? `&from=${from}` : ''}`}
                  title={<Highlight text={x.name} q={q} />}
                  sub={properties[0] ? `${propertyAddress(properties[0])}${properties.length > 1 ? ` and ${properties.length - 1} more` : ''}` : undefined} />
              ))}
            </Group></div>
          )}
          {q?.trim() && matches.length === 0 && <p className="px-4 pt-2 text-[15px] text-dim">No one called <b>{q.trim()}</b> – add them below.</p>}
        </div>
      ) : null}

      <form action={newJobAction}>
        {from && <input type="hidden" name="from" value={from} />}
        {c ? <input type="hidden" name="customerId" value={c.id} /> : (
          <Step title={customersOn && !pickedDay ? (q?.trim() ? 'Not found? New customer' : 'Or a new customer') : 'Who?'} testId="new-customer">
            <div className="space-y-3 rounded-[12px] bg-white p-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><span className="font-semibold">First name</span><input name="firstName" required defaultValue={typedName.split(/\s+/)[0] ?? ''} autoComplete="off" className={input} /></label>
                <label className="block"><span className="font-semibold">Surname (optional)</span><input name="surname" defaultValue={typedName.split(/\s+/).slice(1).join(' ')} autoComplete="off" className={input} /></label>
              </div>
              <label className="block"><span className="font-semibold">Mobile</span><input name="phone" inputMode="tel" defaultValue={typedPhone} autoComplete="off" className={input} /></label>
              <AddressBoxes prefix="bill_" legend="Their address (optional)" finder={finder} fold />
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="same" value="yes" defaultChecked className="size-6 accent-van" /><span className="font-semibold">The job is at this address</span></label>
            </div>
          </Step>
        )}

        {c && (
          <Step title="Where?">
            <WhereList one={props.length === 1 && !offerSame ? propertyAddress(props[0]) : null}>
              {props.map((x, i) => (
                <label key={x.id} className="block">
                  <input type="radio" name="where" value={x.id} defaultChecked={i === 0} className="peer sr-only" />
                  <span className={row}><span className="font-semibold">{propertyAddress(x)}</span></span>
                </label>
              ))}
              {offerSame && (
                <label className="block">
                  <input type="radio" name="where" value="same" defaultChecked={props.length === 0} className="peer sr-only" />
                  <span className={row}><span><b className="font-semibold">Same as their address</b><span className="block text-[15px] text-dim">{billingAddress(c)}</span></span></span>
                </label>
              )}
              <label className="block">
                <input type="radio" name="where" value="new" defaultChecked={props.length === 0 && !offerSame} className="peer sr-only" />
                <span className={row}><span className="font-semibold">Somewhere else</span></span>
              </label>
            </WhereList>
          </Step>
        )}
        <div data-job-address className="mx-4 mt-2 rounded-[12px] bg-white p-4">
          <AddressBoxes prefix="job_" legend="Where’s the job?" finder={finder} fold />
        </div>

        <Step title="What?">
          <div className="grid grid-cols-3 gap-1">
            {JOB_KINDS.map((k) => (
              <label key={k.value} className="block">
                <input type="radio" name="kind" value={k.value} required defaultChecked={usual === k.value} className="peer sr-only" />
                <span className={`${chipCls} flex-col`}>{k.label}<span className="text-[13px] font-normal opacity-75">{kindLength(k)}</span></span>
              </label>
            ))}
          </div>
        </Step>

        <Step title="When?">
          {pickedDay && bookOn ? (
            <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4" data-testid="when-day">
              <input type="radio" name="day" value="pick" defaultChecked className="sr-only" tabIndex={-1} aria-hidden />
              <b className="text-[17px] font-semibold text-van">{dayName}</b>
              <Link href={`/inbox/jobs/new?${new URLSearchParams({ ...(customer ? { customer } : {}), ...(from ? { from } : {}) })}`} className={plainBtn}>Another day</Link>
            </div>
          ) : (
            <>
              {bookOn && <WeekStrip tiles={tiles} name="day" checked={null} required />}
              <div className={`grid gap-1 ${bookOn ? 'mt-1 grid-cols-2' : 'grid-cols-1'}`}>
                {bookOn && <label className="block"><input type="radio" name="day" value="pick" required className="peer sr-only" /><span className={`${chipBase} min-h-11 bg-white`}>Pick a date</span></label>}
                <label className="block"><input type="radio" name="day" value="later" required defaultChecked={!bookOn} className="peer sr-only" /><span className={`${chipBase} bg-white ${bookOn ? 'min-h-11' : 'min-h-[52px]'}`}>Not booked yet</span></label>
              </div>
            </>
          )}
          {bookOn && (
            <div data-when-time>
              <label data-pick-date className={`mb-1 min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4 ${pickedDay ? 'hidden' : 'flex'}`}>
                <span className="font-semibold text-van">Date</span>
                <input type="date" name="pickDate" defaultValue={pickedDay ?? undefined} min={range.first} max={range.last} aria-label="Pick a date" className="min-h-11 rounded-[10px] bg-enamel px-2 text-base" />
              </label>
              <div className="mt-1"><TimeChips slot="exact" time={dayStart(eng.settings)} /></div>
            </div>
          )}
          {bookOn && <DayJobs jobs={dayJobs} labels={labels} fields="newJob" best={fits?.byDate} canSuggest={!!fits} />}
          <WhenHelper booked={booked} workdays={eng.settings.workdays}>
            {bookOn && <div data-when-time><TextSwitch on={false} extra={<span className="block truncate text-[13px] text-dim" title={confirmText}>Off unless you switch it on</span>} /></div>}
          </WhenHelper>
        </Step>

        <Group>
          <FoldRow testId="more-details" title="How they got in touch, notes" value="optional">
            <div className="px-4 pt-3 pb-4">
              <fieldset>
                <legend className="pb-1.5 font-semibold">How did they get in touch?</legend>
                <div className="grid grid-cols-3 gap-1">
                  {CONTACT_WAYS.map((w) => (
                    <label key={w.value} className="block"><input type="radio" name="contact" value={w.value} className="peer sr-only" /><span className={`${chipBase} min-h-[52px] bg-enamel`}>{w.label}</span></label>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className="block pt-3 pb-1.5 font-semibold">Notes</span>
                <textarea name="notes" rows={3} className="w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-base" />
              </label>
            </div>
          </FoldRow>
        </Group>
      </form>
    </main>
  );
}
