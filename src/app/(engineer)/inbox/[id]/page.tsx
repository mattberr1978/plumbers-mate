import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { JOB_LABELS } from '@/domain/jobs';
import { travelBand } from '@/domain/travel';
import { getEnquiry } from '@/server/enquiries';
import { requireEngineer } from '@/server/session';
import { FlagBadges, TravelPill, whenLabel } from '@/components/inbox/bits';
import { declineAction, doneAction, reopenAction, snoozeAction } from '../actions';
import CallBackButton from './call-back-button';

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
        {closed && <p className="mt-2 rounded bg-slate-100 p-2 text-sm">Closed: {e.status}{e.outcome ? ` (${e.outcome.replace('_', ' ')})` : ''}</p>}
      </section>

      <section className="space-y-3 p-4">
        {(e.summary || e.flags.length > 0 || e.address || e.boilerMake) && (
          <div className="space-y-2 rounded-xl border-l-4 border-slate-900 bg-white p-3">
            <h2 className="text-sm font-semibold text-slate-500">What’s wrong</h2>
            {e.summary && <p className="text-lg font-semibold leading-snug">{e.summary}</p>}
            <FlagBadges flags={e.flags} />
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
        <CallBackButton id={e.id} disabled={!e.customerPhone} />
        {closed ? (
          <form action={reopenAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-xl border bg-white">Reopen</button></form>
        ) : (
          <>
            <form action={doneAction.bind(null, e.id)} className="flex gap-2">
              <select name="outcome" className="min-h-12 flex-1 rounded-xl border bg-white px-3" defaultValue="">
                <option value="">Done – no outcome</option>
                <option value="won">Done – won the job</option>
                <option value="lost">Done – lost it</option>
                <option value="not_suitable">Done – not suitable</option>
              </select>
              <button className="min-h-12 rounded-xl bg-slate-900 px-5 font-semibold text-white">Done</button>
            </form>
            <div className="grid grid-cols-2 gap-2">
              <form action={snoozeAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-xl border bg-white">Snooze</button></form>
              <form action={declineAction.bind(null, e.id)}><button className="min-h-12 w-full rounded-xl border border-red-300 bg-white text-red-700">Decline politely</button></form>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
