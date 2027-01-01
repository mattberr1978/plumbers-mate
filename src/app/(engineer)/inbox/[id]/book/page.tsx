import { notFound } from 'next/navigation';
import { formatPhone } from '@/domain/customer';
import { getDb } from '@/db/client';
import { defaultSlot, installLengthNote, bookingDays, bookingRange, exactTimeOptions, type BookingSlot } from '@/domain/booking';
import { formatHour } from '@/domain/time';
import { activeBooking } from '@/server/bookings';
import { bookingWho } from '@/server/book-customer';
import { billingAddress } from '@/server/customers';
import { AddressBoxes } from '@/components/address-boxes';
import { getEnquiry } from '@/server/enquiries';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { bookAction } from '../../actions';
import { render } from '@/server/templates';
import { AppHeader } from '@/components/inbox/tabs';
import BookSummary from './book-summary';
import DayJobs from './day-jobs';
import { Step, TimeChips, WeekStrip } from './pieces';
import { bookingDefault, dayStart, dayTiles, fitWords, VISIT_ASKED } from './booking-ui';
import { visitChoices } from '@/server/visit';
import { MAX_VISIT_PROPERTIES, perPropertyMinutes, visitLength, visitMinutes } from '@/domain/visit';
import { FoldRow, Group, Row, StaticRow } from '@/components/ui/grouped';
import { inboxLabel } from '@/server/inbox';
import { jobsByDate, slotsByDay } from '@/server/suggest';
import { getProviders } from '@/providers';
import { bookingWindow as windowOf } from '@/domain/booking';
import { systemClock } from '@/domain/time';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Book it' };

const whoRow = 'flex min-h-[52px] items-center rounded-[12px] border-2 border-transparent bg-white px-4 py-2 text-van peer-checked:border-van peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cold';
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
  const who = e.customerName ?? (e.customerPhone ? formatPhone(e.customerPhone) : 'this customer');
  const canText = e.phoneKind === 'mobile' && !!e.customerPhone;

  const timeLabels = Object.fromEntries(exactTimeOptions().map((t) => [t, formatHour(t)]));
  const lengthNote = installLengthNote(e.jobType);
  // C7: the landlord's other properties that can go on the same visit (empty when the feature is off).
  const visitList = await visitChoices(db, eng, id);
  const ticked = new Set(visitList.length ? (current?.extraProperties ?? []).map((x) => x.propertyId) : []);
  // Properties already on the visit make it longer: the "how long" row and the best fits use the whole visit.
  const visitMins = ticked.size ? visitMinutes(e.jobType, ticked.size + 1) : null;
  // BS: what's already on each day, and the best few slots by driving.
  const jobs = await jobsByDate(db, eng, systemClock, id);
  const { start: ws, end: we } = windowOf(days[0].value, 'exact', e.jobType, '09:00', visitMins);
  const fits = await slotsByDay(db, getProviders(db), eng, { postcode: e.postcode, length: Math.round((we.getTime() - ws.getTime()) / 60000), except: id }, systemClock);
  const suggestions = fits.top.slice(0, 3);
  // Days the job can't be suggested on (weekends, away…) shouldn't say "no gap": only the 14 tiles that are working days get a verdict.
  const canSuggest = Math.round((we.getTime() - ws.getTime()) / 60000) < 300;
  const picked = pick && /^\d{4}-\d{2}-\d{2}$/.test(pick) ? pick : null;
  const pickedTime = at && /^\d{2}:\d{2}$/.test(at) ? at : null;
  const dayLabels = Object.fromEntries(days.map((d, i) => [d.value, i === 0 ? `today, ${d.label}` : d.label]));
  const template = canText ? render(eng, 'bookingConfirm') : null;
  const { saved, match, prefill } = await bookingWho(db, eng, id);
  const askWho = !saved && !!prefill;
  const finder = isFeatureOn(eng, 'addressFinder');

  const usual = defaultSlot(e.jobType);
  const pre = bookingDefault({ picked, pickedTime, current: current ? { bookedDate: current.bookedDate, slot: current.slot as BookingSlot, exactTime: current.exactTime } : null, best: fits.byDate, top: suggestions[0] ?? null, usual, start: dayStart(eng.settings) });
  const preTile = pre.date && days.some((d) => d.value === pre.date) ? pre.date : null;
  const tiles = dayTiles(days, jobs);
  const minutes = Math.round((we.getTime() - ws.getTime()) / 60000);
  const length = visitMins ? `${visitLength(visitMins)} – ${ticked.size + 1} properties`
    : lengthNote ? `all day – ${lengthNote}` : minutes % 60 ? `about ${minutes} min` : `about ${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
  const whoLine = match ? { title: match.name, sub: `Saved customer${billingAddress(match) ? ` · ${billingAddress(match)}` : ''}` }
    : prefill?.firstName ? { title: [prefill.firstName, prefill.surname].filter(Boolean).join(' '), sub: 'New customer – saved as you book' }
    : { title: who, sub: 'Just booking it – not saved' };
  const showFits = suggestions.length > 0 && !(picked && !pickedTime);
  const fitRow = (sg: (typeof suggestions)[number]) => (
    <Row key={`${sg.date}${sg.time}`} href={`/inbox/${id}/book?pick=${sg.date}&at=${sg.time}`} testId="suggestion"
      title={`${sg.label}, ${sg.timeLabel}`} sub={fitWords(sg)}
      value={pre.date === sg.date && pre.slot === 'exact' && pre.time === sg.time ? <span className="font-semibold text-go">Picked</span> : undefined} />
  );

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-36">
      <AppHeader title={current ? 'Change booking' : 'Book it'} sub={current ? `for ${who}` : undefined} back={{ href: `/inbox/${id}`, label: who }} />
      <form action={bookAction.bind(null, id)}>
        {error && <p role="alert" className="mx-4 mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}

        <Group>
          {saved ? (
            <Row href={`/inbox/customers/${saved.id}`} testId="book-customer" title={saved.name} sub={billingAddress(saved) || undefined} />
          ) : askWho ? (
            <FoldRow testId="book-who" title={whoLine.title} sub={whoLine.sub} value={<span className="font-semibold text-cold-ink">Change</span>}>
              <style>{'form:not(:has(input[name="who"][value="new"]:checked)) [data-new-customer]{display:none}'}</style>
              <fieldset className="space-y-2 bg-enamel p-3">
                <legend className="sr-only">Who for?</legend>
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
                <div data-new-customer className="space-y-3 rounded-[12px] bg-white p-4">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block"><span className="font-semibold">First name</span><input name="firstName" defaultValue={prefill!.firstName} autoComplete="off" className={box} /></label>
                    <label className="block"><span className="font-semibold">Surname</span><input name="surname" defaultValue={prefill!.surname} autoComplete="off" className={box} /></label>
                  </div>
                  <label className="block"><span className="font-semibold">Mobile</span><input name="phone" inputMode="tel" defaultValue={prefill!.phone} autoComplete="off" className={box} /></label>
                  <AddressBoxes prefix="bill_" legend="Their address" finder={finder} value={{ line1: prefill!.line1, town: prefill!.town, postcode: prefill!.postcode }} />
                </div>
              </fieldset>
            </FoldRow>
          ) : (
            <StaticRow title={who} />
          )}
          <StaticRow testId="book-what" title={inboxLabel(e.jobType, e.source)} value={length} />
        </Group>

        {visitList.length > 0 && (
          <Group testId="visit-properties" footer={`Same visit, up to ${MAX_VISIT_PROPERTIES} in all – about ${perPropertyMinutes(e.jobType)} min each. One text lists every address.`}>
            <input type="hidden" name={VISIT_ASKED} value="1" />
            <FoldRow testId="visit-add" title="Add another property" sub={e.address ? `As well as ${e.address}` : undefined} open={ticked.size > 0} count={ticked.size || undefined}>
              <div className="divide-y divide-hairline">
                {visitList.map((v) => (
                  <label key={v.propertyId} className="flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2" data-testid="visit-property">
                    <input type="checkbox" name="visitProperty" value={v.propertyId} defaultChecked={ticked.has(v.propertyId)} className="size-6 shrink-0 accent-van" />
                    <span className="min-w-0">
                      <span className="block truncate text-[17px] font-semibold text-van">{v.address}</span>
                      {v.postcode && <span className="block text-[15px] text-dim">{v.postcode}</span>}
                    </span>
                  </label>
                ))}
              </div>
            </FoldRow>
          </Group>
        )}

        {showFits && (
          <Group title={`Best fits${e.postcode ? ` for ${e.postcode}` : ''}`} testId="suggestions" footer={e.postcode ? undefined : 'No postcode yet, so these just fill the first gaps.'}>
            {fitRow(suggestions[0])}
            {suggestions.length > 1 && (
              <FoldRow title={`${suggestions.length - 1} more good time${suggestions.length === 2 ? '' : 's'}`}>
                <div className="divide-y divide-steel/70">{suggestions.slice(1).map(fitRow)}</div>
              </FoldRow>
            )}
          </Group>
        )}

        <Step title="Which day?">
          <WeekStrip tiles={tiles} name="date" checked={preTile} />
          <label className="mt-1 flex min-h-[52px] items-center justify-between gap-3 rounded-[12px] bg-white px-4">
            <span className="text-[17px] font-semibold text-van">Later date</span>
            <input type="date" name="laterDate" min={range.first} max={range.last} defaultValue={pre.date && !preTile ? pre.date : ''} className="min-h-11 rounded-[10px] bg-enamel px-2 text-base" />
          </label>
        </Step>

        <Step title="What time?">
          {lengthNote && <p className="px-4 pb-1.5 text-[15px] text-dim">An install takes {lengthNote}, so All day is picked for you.</p>}
          <TimeChips slot={pre.slot} time={pre.time} />
          <DayJobs jobs={jobs} labels={dayLabels} best={fits.byDate} canSuggest={canSuggest} />
        </Step>

        <BookSummary template={template} who={who} timeLabels={timeLabels} changing={!!current} />
      </form>
    </main>
  );
}
