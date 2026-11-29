import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { BOOKING_SLOTS, SLOT_HOURS, bookingDays, exactTimeOptions } from '@/domain/booking';
import { formatHour } from '@/domain/time';
import { activeBooking } from '@/server/bookings';
import { getEnquiry } from '@/server/enquiries';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { bookAction } from '../../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Book it' };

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
  const who = e.customerName ?? e.customerPhone ?? 'this customer';
  const canText = e.phoneKind === 'mobile' && !!e.customerPhone;

  return (
    <main className="mx-auto min-h-dvh max-w-lg bg-slate-50 pb-8">
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-slate-900 px-4 py-3 text-white">
        <Link href={`/inbox/${id}`} className="text-2xl" aria-label="Back to the enquiry">←</Link>
        <h1 className="truncate text-lg font-bold">{current ? 'Change booking' : 'Book it'}: {who}</h1>
      </header>
      <form action={bookAction.bind(null, id)} className="space-y-5 p-4">
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-semibold text-red-800">{error}</p>}

        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Which day?</legend>
          <div className="grid grid-cols-2 gap-2">
            {days.map((d, i) => (
              <label key={d.value} className="block">
                <input type="radio" name="date" value={d.value} required defaultChecked={current ? current.bookedDate === d.value : false} className="peer sr-only" />
                <span className="flex min-h-12 items-center justify-center rounded-xl border-2 border-transparent bg-white px-2 font-semibold peer-checked:border-slate-900 peer-checked:bg-slate-900 peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
                  {i === 0 ? 'Today' : d.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">What time?</legend>
          <div className="grid gap-2">
            {BOOKING_SLOTS.map((s) => (
              <label key={s} className="block">
                <input type="radio" name="slot" value={s} required defaultChecked={current?.slot === s} className="peer sr-only" />
                <span className="flex min-h-14 items-center rounded-xl border-2 border-transparent bg-white px-4 text-lg font-semibold peer-checked:border-slate-900 peer-checked:bg-slate-900 peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
                  {s === 'exact' ? 'Exact time' : SLOT_HOURS[s].label}
                </span>
              </label>
            ))}
          </div>
          <label className="block">
            <span className="text-sm text-slate-600">Only if you picked “Exact time”:</span>
            <select name="time" defaultValue={current?.exactTime ?? '09:00'} className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 text-lg">
              {exactTimeOptions().map((t) => <option key={t} value={t}>{formatHour(t)}</option>)}
            </select>
          </label>
        </fieldset>

        <p className="text-sm text-slate-600">{canText ? `${who} gets a text to confirm.` : 'There’s no mobile number to text, so nothing will be sent.'}</p>
        <button className="min-h-14 w-full rounded-xl bg-green-600 text-lg font-bold text-white">{current ? 'Save the change' : 'Book it'}</button>
      </form>
    </main>
  );
}
