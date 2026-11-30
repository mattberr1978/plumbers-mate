import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { JOB_LABELS } from '@/domain/jobs';
import { travelBand } from '@/domain/travel';
import { conversionNote } from '@/domain/bigjob';
import { isFeatureOn } from '@/server/features';
import { getEnquiry } from '@/server/enquiries';
import { activeBooking, bookingText } from '@/server/bookings';
import { requireEngineer } from '@/server/session';
import { FlagBadges, TravelPill, whenLabel } from '@/components/inbox/bits';
import { cancelBookingAction, declineAction, doneAction, outcomeAction, reopenAction, snoozeAction } from '../actions';
import { gasAppText } from '@/server/gasapp';
import CallBackButton from './call-back-button';
import CopyToGasApp from './copy-to-gasapp';

export const dynamic = 'force-dynamic';

const ANSWER_LABELS: Record<string, string> = {
  propertyType: 'Property', bedrooms: 'Bedrooms', bathrooms: 'Bathrooms', boilerType: 'Current boiler', boilerLocation: 'Boiler location', timescale: 'Timescale',
};

export default async function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const eng = await requireEngineer();
  const db = await getDb();
  const e = await getEnquiry(db, eng.id, id);
  if (!e) notFound();

  let simulatedRecording: string | null = null;
  if (e.recordingKey) {
    const f = await getProviders(db).files.get(e.recordingKey);
    if (f?.contentType === 'text/plain') simulatedRecording = new TextDecoder().decode(f.data);
  }
  const answers = (e.installAnswers ?? null) as Record<string, string | number> | null;
  const bigJobsOn = isFeatureOn(eng, 'bigJobAlert');
  const flags = bigJobsOn ? e.flags : e.flags.filter((f) => f !== 'big_job');
  const conversion = bigJobsOn && e.transcript ? conversionNote(e.transcript) : null;
  const bookItOn = isFeatureOn(eng, 'bookIt');
  const booking = bookItOn ? await activeBooking(db, eng.id, e.id) : null;
  const closed = e.status === 'done' || e.status === 'declined';

  return (
    <main className="mx-auto min-h-dvh max-w-lg bg-slate-50 pb-8">
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-slate-900 px-4 py-3 text-white">
        <Link href="/inbox" className="text-2xl" aria-label="Back to inbox">←</Link>
        <h1 className="truncate text-lg font-bold">{e.jobType ? JOB_LABELS[e.jobType] : 'Enquiry'}</h1>
      </header>

      <section className="space-y-1 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xl font-semibold">{e.customerName ?? (e.phoneKind === 'withheld' ? 'Withheld number' : 'No name given')}</p>
            <p className="text-slate-700">{e.postcode ?? 'Postcode not given'}{e.areaName ? ` · ${e.areaName}` : ''}</p>
            <p className="text-sm text-slate-500">{whenLabel(e.createdAt)} · via {e.source.replace('_', ' ')}</p>
            {e.customerPhone && <p className="text-sm text-slate-500">{e.customerPhone} ({e.phoneKind})</p>}
          </div>
          <TravelPill band={travelBand(e.travelMinutes, eng.settings)} minutes={e.travelMinutes} />
        </div>
        {booking && (
          <div className="mt-2 space-y-2 rounded-xl bg-green-50 p-3" data-testid="booking-box">
            <p className="text-lg font-bold text-green-900">Booked: {bookingText(booking)}</p>
            <div className="grid grid-cols-2 gap-2">
              <Link href={`/inbox/${e.id}/book`} className="flex min-h-12 items-center justify-center rounded-xl border bg-white font-semibold">Change</Link>
              <form action={cancelBookingAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-xl border border-red-300 bg-white font-semibold text-red-700">Cancel</button></form>
            </div>
          </div>
        )}
        {closed && <p className="mt-2 rounded bg-slate-100 p-2 text-sm">{e.status === 'done' ? 'Done' : 'Not for me'}{e.outcome === 'won' ? ' – got the job' : e.outcome === 'lost' ? ' – didn’t get it' : ''}</p>}
      </section>

      <section className="space-y-3 p-4">
        {(e.summary || flags.length > 0 || conversion || e.address || e.boilerMake) && (
          <div className="space-y-2 rounded-xl border-l-4 border-slate-900 bg-white p-3">
            <h2 className="text-sm font-semibold text-slate-500">What’s wrong</h2>
            {e.summary && <p className="text-lg font-semibold leading-snug">{e.summary}</p>}
            <FlagBadges flags={flags} />
            {conversion && <p className="rounded bg-orange-50 p-2 text-sm font-semibold text-orange-900">{conversion}</p>}
            {e.flags.includes('gas_smell') && <p className="rounded bg-red-50 p-2 text-sm font-semibold text-red-800">They mentioned a gas smell – check they’ve rung 0800 111 999.</p>}
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
              {e.address && <><dt className="text-slate-500">Address</dt><dd>{e.address}{e.postcode ? `, ${e.postcode}` : ''}</dd></>}
              {e.boilerMake && <><dt className="text-slate-500">Boiler</dt><dd>{e.boilerMake}</dd></>}
            </dl>
          </div>
        )}
        {e.recordingKey && (simulatedRecording !== null ? (
          <div className="rounded-xl bg-white p-3 text-sm"><b>🎙 Voicemail (simulated):</b> {simulatedRecording}</div>
        ) : (
          <audio controls src={`/api/files/${e.recordingKey}`} className="w-full" />
        ))}
        {e.transcript && (
          <div className="rounded-xl bg-white p-3">
            <h2 className="text-sm font-semibold text-slate-500">What they said</h2>
            <p className="whitespace-pre-wrap">{e.transcript}</p>
          </div>
        )}
        {answers && (
          <div className="rounded-xl bg-white p-3">
            <h2 className="text-sm font-semibold text-slate-500">Boiler details</h2>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              {Object.entries(answers).map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-slate-500">{ANSWER_LABELS[k] ?? k}</dt><dd>{String(v).replace(/_/g, ' ')}</dd></div>
              ))}
            </dl>
          </div>
        )}
        {e.photoKeys.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {e.photoKeys.map((k) => (
              <a key={k} href={`/api/files/${k}`} target="_blank"><img src={`/api/files/${k}`} alt="Customer photo" className="aspect-square w-full rounded-lg object-cover" /></a>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3 px-4">
        <CallBackButton id={e.id} disabled={!e.customerPhone} who={e.customerName ?? e.customerPhone ?? 'them'} />
        {bookItOn && !booking && !closed && (
          <Link href={`/inbox/${e.id}/book`} className="flex min-h-14 w-full items-center justify-center rounded-xl bg-orange-500 text-lg font-bold text-white">Book it</Link>
        )}
        {isFeatureOn(eng, 'copyToGasApp') && (
          <CopyToGasApp text={gasAppText({ ...e, booked: booking ? bookingText(booking) : null })} />
        )}
        {closed ? (
          <div className="space-y-2 rounded-xl bg-white p-3">
            {e.status === 'done' && !e.outcome && (
              <>
                <p className="font-semibold">Did you get the job? <span className="font-normal text-slate-500">(optional)</span></p>
                <div className="grid grid-cols-2 gap-2">
                  <form action={outcomeAction.bind(null, e.id, 'won')}><button className="min-h-12 w-full rounded-xl border bg-white font-semibold">Yes</button></form>
                  <form action={outcomeAction.bind(null, e.id, 'lost')}><button className="min-h-12 w-full rounded-xl border bg-white font-semibold">No</button></form>
                </div>
              </>
            )}
            <form action={reopenAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-xl border bg-white">Put back in my list</button></form>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <form action={doneAction.bind(null, e.id)}><button className="min-h-14 w-full rounded-xl bg-slate-900 font-semibold text-white">Done</button></form>
            <form action={snoozeAction.bind(null, e.id)}><button className="min-h-14 w-full rounded-xl border bg-white font-semibold">Later</button></form>
            <form action={declineAction.bind(null, e.id)}><button className="min-h-14 w-full rounded-xl border border-red-300 bg-white font-semibold text-red-700">Not for me</button></form>
          </div>
        )}
      </section>
    </main>
  );
}
