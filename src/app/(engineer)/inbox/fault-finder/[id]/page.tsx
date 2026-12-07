import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import {
  CHANGES, SAFETY, SAFETY_IDS, UNSAFE_STEPS, YES_NO, YES_NO_LABELS, factLabel, type CauseStatus, type Ranked,
} from '@/domain/kt';
import { AppHeader } from '@/components/inbox/tabs';
import { isOptedOut } from '@/server/enquiries';
import { isFeatureOn } from '@/server/features';
import { getFaultFind } from '@/server/fault-finder';
import { requireEngineer } from '@/server/session';
import { BusyButton } from '@/components/inbox/busy-button';
import {
  backAction, changesAction, enoughAction, factAction, fixAction, noticeAction, problemAction, recordAction, safetyAction, testAction, textAction,
} from '../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Fault finder' };

const bigBtn = 'flex min-h-[56px] w-full items-center justify-center rounded-[14px] px-3 text-center text-[18px] font-bold';
const STATUS: Record<CauseStatus, { label: string; cls: string }> = {
  confirmed: { label: 'Found', cls: 'bg-go text-white' },
  most_likely: { label: 'Most likely', cls: 'bg-primary text-white' },
  possible: { label: 'Possible', cls: 'bg-enamel text-van' },
  doesnt_fit: { label: 'Doesn’t fit', cls: 'bg-steel text-dim' },
  ruled_out: { label: 'Tested OK', cls: 'bg-steel text-dim' },
};
const CAREFUL = 'Likely causes and tests – not a diagnosis. You decide. For anything inside the appliance, see the service procedure section in your manuals app.';

export default async function FaultFinderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; sent?: string }> }) {
  const { id } = await params;
  const { error, sent } = await searchParams;
  const eng = await requireEngineer();
  const db = await getDb();
  const v = await getFaultFind(db, eng, id);
  if (!v) notFound();
  const { state: s, stage, enquiry: e, find: f } = v;
  const who = e?.customerName ?? e?.customerPhone ?? null;
  const back = e ? { href: `/inbox/${e.id}`, label: who ?? 'The job' } : { href: '/inbox/paperwork', label: 'Paperwork' };
  const certsOn = isFeatureOn(eng, 'certificates') && isFeatureOn(eng, 'paperwork');
  const invoicesOn = isFeatureOn(eng, 'invoices') && isFeatureOn(eng, 'paperwork');
  const canStepBack = stage !== 'done' && stage !== 'unsafe' && (stage !== 'safety' || Object.keys(s.safety).length > 0);
  const answeredSafety = SAFETY_IDS.filter((q) => s.safety[q]).length;
  const stepLabel: Record<typeof stage, string> = {
    safety: `Safety check ${answeredSafety + 1} of ${SAFETY_IDS.length}`, unsafe: 'Stop – unsafe', problem: 'Step 1 · The problem',
    facts: 'Step 2 · Is / is not', changes: 'Step 3 · What’s changed', causes: 'Step 4 · Likely causes – test and record', done: 'Sorted',
  };

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-24">
      <AppHeader title="Fault finder" sub={[f.makeModel, f.faultCode, who].filter(Boolean).join(' · ') || 'A job not in the app'} back={back} />
      <div className="px-[18px]">
        {error && <p role="alert" className="mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}

        <div className="mt-4 flex items-center justify-between gap-3" data-testid="ff-step">
          <p className="text-[15px] font-bold text-dim">{stepLabel[stage]}</p>
          {canStepBack && <form action={backAction.bind(null, id)}><BusyButton className="min-h-11 rounded-[12px] border-2 border-steel px-4 font-bold">‹ Back</BusyButton></form>}
        </div>

        {v.historyLine && stage !== 'done' && stage !== 'unsafe' && (
          <p className="mt-3 rounded-[12px] border-l-4 border-ochre bg-white px-3.5 py-2.5 font-bold" data-testid="ff-history">{v.historyLine}</p>
        )}

        {stage === 'safety' && v.safety && (() => {
          const q = SAFETY.find((x) => x.id === v.safety)!;
          return (
            <section className="mt-3" data-testid="ff-safety">
              <p className="inline-block rounded-full bg-alarm-soft px-3 py-1 text-sm font-bold text-alarm">Safety first</p>
              <h2 className="mt-2 font-cond text-[30px] leading-[1.1] font-bold">{q.question}</h2>
              <p className="mt-2 text-[15.5px] text-van-2">{q.hint}</p>
              <div className="mt-4 grid gap-2.5">
                {YES_NO.map((a) => (
                  <form key={a} action={safetyAction.bind(null, id, q.id, a)}>
                    <BusyButton className={`${bigBtn} ${a === 'unsure' ? 'border-2 border-steel bg-white' : 'bg-van text-white'}`}>{YES_NO_LABELS[a]}</BusyButton>
                  </form>
                ))}
              </div>
              <p className="mt-2 text-sm text-dim">Not sure counts as yes.</p>
            </section>
          );
        })()}

        {stage === 'unsafe' && (
          <section className="mt-3 rounded-[16px] bg-alarm-soft p-3.5" data-testid="ff-unsafe">
            <p className="font-cond text-[28px] leading-tight font-bold text-alarm">Stop – make it safe</p>
            <p className="mt-1 font-bold">Found: {SAFETY.filter((q) => s.safety[q.id] && s.safety[q.id] !== 'no').map((q) => q.found).join('; ')}</p>
            <ol className="mt-2 ml-5 list-decimal space-y-1 text-[16px]">{UNSAFE_STEPS.map((x) => <li key={x}>{x}</li>)}</ol>
            {certsOn
              ? <form action={noticeAction.bind(null, id)} className="mt-3"><BusyButton className={`${bigBtn} bg-alarm text-white`} data-testid="ff-notice">{s.noticeId ? 'Open the warning notice' : 'Fill in the warning notice'}</BusyButton></form>
              : <p className="mt-3 font-bold">Fill in a warning notice.</p>}
          </section>
        )}

        {stage === 'problem' && (
          <section className="mt-3" data-testid="ff-problem">
            <h2 className="font-cond text-[28px] leading-[1.1] font-bold">What should it do, and what is it doing?</h2>
            {(e?.summary || v.ruledOut.length > 0) && (
              <div className="mt-3 rounded-[12px] bg-white p-3 text-[15.5px]">
                {e?.summary && <p><span className="text-dim">They said:</span> {e.summary}</p>}
                {v.ruledOut.length > 0 && <p className="mt-1"><span className="text-dim">Ruled out by phone:</span> {v.ruledOut.join(' · ')}</p>}
              </div>
            )}
            <form action={problemAction.bind(null, id)} className="mt-3 space-y-3">
              <label className="block"><span className="text-sm font-bold text-dim">Make and model</span>
                <input name="makeModel" defaultValue={f.makeModel ?? ''} placeholder="e.g. Worcester Bosch Greenstar 30i" maxLength={60} className="mt-1 min-h-12 w-full rounded-[10px] border-2 border-steel bg-white px-3 text-base" />
              </label>
              <label className="block"><span className="text-sm font-bold text-dim">The problem in one line</span>
                <textarea name="statement" required defaultValue={v.suggested} rows={3} maxLength={160} className="mt-1 w-full rounded-[10px] border-2 border-steel bg-white p-2.5 text-base" />
              </label>
              <p className="text-sm text-dim">e.g. “Greenstar 30i: no CH, HW fine, EA after 3 ignition attempts”</p>
              <BusyButton className={`${bigBtn} bg-van text-white`}>Next</BusyButton>
            </form>
          </section>
        )}

        {stage === 'facts' && (
          <section className="mt-3" data-testid="ff-fact">
            {v.next ? (
              <>
                <p className="inline-block rounded-full bg-enamel px-3 py-1 text-sm font-bold text-van">{v.next.dimension}</p>
                <h2 className="mt-2 font-cond text-[30px] leading-[1.1] font-bold">{v.next.question}</h2>
                <div className="mt-4 grid gap-2.5">
                  {v.next.options.map((o) => (
                    <form key={o.value} action={factAction.bind(null, id, v.next!.id, o.value)}>
                      <BusyButton className={`${bigBtn} bg-van text-white`}>{o.label}</BusyButton>
                    </form>
                  ))}
                </div>
              </>
            ) : <p className="text-[16px]">Nothing more to ask.</p>}
            <form action={enoughAction.bind(null, id)} className="mt-3"><BusyButton className={`${bigBtn} border-2 border-steel bg-white`}>That’s enough – show likely causes</BusyButton></form>
            <Answered s={s} />
          </section>
        )}

        {stage === 'changes' && (
          <section className="mt-3" data-testid="ff-changes">
            <h2 className="font-cond text-[28px] leading-[1.1] font-bold">Anything different or changed lately?</h2>
            <form action={changesAction.bind(null, id)} className="mt-3 space-y-2">
              {CHANGES.map((c) => (
                <label key={c.id} className="flex min-h-[52px] items-center gap-3 rounded-[12px] bg-white px-3.5 text-[17px] font-semibold">
                  <input type="checkbox" name="change" value={c.id} className="size-6 accent-van" />{c.label}
                </label>
              ))}
              <BusyButton className={`${bigBtn} mt-2 bg-van text-white`}>Next</BusyButton>
              <p className="text-sm text-dim">Tick none if nothing’s changed.</p>
            </form>
            <Answered s={s} />
          </section>
        )}

        {stage === 'causes' && (
          <section className="mt-3" id="causes" data-testid="ff-causes">
            {v.ranked.length === 0 && <p className="rounded-[12px] bg-white p-3 text-[16px]">No suggestions right now – carry on, and write down what you find below.</p>}
            <ol className="space-y-2.5">{v.ranked.map((r, i) => <CauseCard key={r.cause.id} r={r} n={i + 1} id={id} />)}</ol>
            <form action={fixAction.bind(null, id)} className="mt-5 space-y-3 rounded-[16px] border-2 border-van bg-white p-3.5" data-testid="ff-fix">
              <h2 className="font-cond text-[24px] font-bold">Confirm the fix</h2>
              <label className="block"><span className="text-sm font-bold text-dim">What was it?</span>
                <select name="cause" defaultValue={v.ranked.find((r) => r.status === 'confirmed' || r.status === 'most_likely')?.cause.id ?? v.ranked[0]?.cause.id ?? 'other'} className="mt-1 min-h-12 w-full rounded-[10px] border-2 border-steel bg-white px-2 text-base">
                  {v.ranked.map((r) => <option key={r.cause.id} value={r.cause.id}>{r.cause.label}</option>)}
                  <option value="other">Something else…</option>
                </select>
              </label>
              <label className="block"><span className="text-sm font-bold text-dim">If something else, what?</span>
                <input name="own" maxLength={60} className="mt-1 min-h-12 w-full rounded-[10px] border-2 border-steel px-3 text-base" />
              </label>
              <label className="block"><span className="text-sm font-bold text-dim">What you did</span>
                <input name="fixed" required maxLength={200} placeholder="e.g. Cleared the condensate trap" className="mt-1 min-h-12 w-full rounded-[10px] border-2 border-steel px-3 text-base" />
              </label>
              <label className="block"><span className="text-sm font-bold text-dim">Parts fitted (one per line – they go on the invoice)</span>
                <textarea name="parts" rows={2} defaultValue={(v.ranked.find((r) => r.status === 'confirmed')?.cause.parts ?? []).join('\n')} className="mt-1 w-full rounded-[10px] border-2 border-steel p-2.5 text-base" />
              </label>
              <BusyButton className={`${bigBtn} bg-primary text-white`}>Fixed – write it up</BusyButton>
            </form>
          </section>
        )}

        {stage === 'done' && s.fix && (
          <section className="mt-3 space-y-3" data-testid="ff-done">
            <div className="rounded-[16px] border-2 border-van bg-white p-3.5">
              <p className="font-cond text-[26px] leading-tight font-bold">{s.fix.label}</p>
              <p className="mt-1 text-sm font-bold text-dim">Job note</p>
              <p className="whitespace-pre-line text-[15.5px]" data-testid="ff-note">{v.note}</p>
            </div>
            {e && <FoundText id={id} body={v.text ?? ''} sentAt={s.textSentAt} sent={sent} canText={e.phoneKind === 'mobile' && !!e.customerPhone && !(e.customerPhone && await isOptedOut(db, eng.id, e.customerPhone))} />}
            {invoicesOn && v.invoiceHref && <Link href={v.invoiceHref} className={`${bigBtn} bg-van text-white`} data-testid="ff-invoice">Invoice – {s.fix.parts.length} part{s.fix.parts.length === 1 ? '' : 's'} filled in</Link>}
            {certsOn && (v.canRecord
              ? <form action={recordAction.bind(null, id)}><BusyButton className={`${bigBtn} border-2 border-van bg-white text-van`} data-testid="ff-record">{s.recordId ? 'Open the service record' : 'Service record – defects filled in'}</BusyButton></form>
              : e && <p className="text-sm text-dim">To fill in a gas record, save them as a customer with their address first.</p>)}
            {e && <Link href={`/inbox/${e.id}`} className="flex min-h-12 items-center font-bold text-van underline">Back to the job</Link>}
          </section>
        )}

        <p className="mt-6 text-sm text-dim">{CAREFUL}</p>
      </div>
    </main>
  );
}

function Answered({ s }: { s: { factOrder: string[]; facts: Record<string, string | undefined> } }) {
  const rows = s.factOrder.filter((k) => s.facts[k]);
  if (!rows.length) return null;
  return (
    <ul className="mt-4 space-y-1 text-[15px] text-van-2" data-testid="ff-answered">
      {rows.map((k) => <li key={k}>✓ {factLabel(k as never, s.facts[k]!)}</li>)}
    </ul>
  );
}

function CauseCard({ r, n, id }: { r: Ranked; n: number; id: string }) {
  const st = STATUS[r.status];
  const faded = r.status === 'doesnt_fit' || r.status === 'ruled_out';
  return (
    <li className={`rounded-[14px] bg-white p-3.5 ${faded ? 'opacity-70' : ''} ${r.status === 'most_likely' ? 'border-2 border-primary' : ''}`} data-testid="ff-cause" data-status={r.status}>
      <div className="flex items-start justify-between gap-2">
        <p className="font-cond text-[22px] leading-tight font-bold">{n}. {r.cause.label}</p>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold ${st.cls}`}>{st.label}</span>
      </div>
      {r.cause.why && <p className="mt-1 text-[15px]">{r.cause.why}</p>}
      {r.fits.length > 0 && <p className="mt-1 text-[15px] text-go">Fits: {r.fits.join(' · ')}</p>}
      {r.against.length > 0 && <p className="mt-1 text-[15px] text-alarm">Doesn’t fit: {r.against.join(' · ')}</p>}
      {r.changed.length > 0 && <p className="mt-1 text-[15px]">Changed: {r.changed.join(' · ')}</p>}
      {r.before > 0 && <p className="mt-1 text-[15px] font-bold text-ochre-ink">Your fix {r.before === 1 ? 'once' : `${r.before} times`} on this boiler</p>}
      {r.cause.test && r.status !== 'ruled_out' && r.status !== 'confirmed' && <p className="mt-2 rounded-[10px] bg-enamel p-2.5 text-[15.5px]"><b>Test first:</b> {r.cause.test}</p>}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        {r.status === 'ruled_out' || r.status === 'confirmed'
          ? <form action={testAction.bind(null, id, r.cause.id, 'undo')} className="col-span-2"><BusyButton className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold">Undo</BusyButton></form>
          : <>
              <form action={testAction.bind(null, id, r.cause.id, 'found')}><BusyButton className="min-h-12 w-full rounded-[12px] bg-van font-bold text-white">Found it</BusyButton></form>
              <form action={testAction.bind(null, id, r.cause.id, 'ok')}><BusyButton className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold">Tested OK</BusyButton></form>
            </>}
      </div>
    </li>
  );
}

function FoundText({ id, body, sentAt, sent, canText }: { id: string; body: string; sentAt?: string; sent?: string; canText: boolean }) {
  if (sentAt) return <p className="rounded-[12px] bg-enamel p-3 font-bold text-go" data-testid="ff-text-sent">Text sent ✓</p>;
  if (!canText) return <p className="text-[15px] text-dim">Can’t text this number – tell them in person.</p>;
  return (
    <form action={textAction.bind(null, id)} className="rounded-[16px] bg-white p-3.5" data-testid="ff-text">
      <label htmlFor="ff-body" className="text-sm font-bold text-dim">Text them (you can change it)</label>
      <textarea id="ff-body" name="body" defaultValue={body} rows={3} maxLength={480} className="mt-1 w-full rounded-[10px] border-2 border-steel p-2.5 text-base" />
      <BusyButton className="mt-2 h-[52px] w-full rounded-[14px] bg-primary text-[18px] font-bold text-white">Send text</BusyButton>
      {sent === 'no' && <p role="status" className="mt-2 font-bold text-alarm">Not sent – tell them in person.</p>}
    </form>
  );
}
