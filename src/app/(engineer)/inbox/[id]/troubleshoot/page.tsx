import Link from 'next/link';
import { formatPhone } from '@/domain/customer';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { TZ } from '@/domain/time';
import {
  ANSWERS, ANSWER_LABELS, OUTCOME_LABELS, customerText, gatePassed, isEnd, progress, type NodeId, type Outcome,
} from '@/domain/troubleshoot';
import { AppHeader } from '@/components/inbox/tabs';
import { isOptedOut } from '@/server/enquiries';
import { isFeatureOn } from '@/server/features';
import { canTroubleshoot, getTroubleshoot } from '@/server/troubleshoot';
import { requireEngineer } from '@/server/session';
import { answerAction, backAction, finishAction, restartAction, sendTextAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Troubleshoot' };

const time = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const OUTCOMES: Outcome[] = ['fixed', 'visit', 'unsafe'];

export default async function TroubleshootPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; sent?: string }> }) {
  const { id } = await params;
  const { error, sent } = await searchParams;
  const eng = await requireEngineer();
  const db = await getDb();
  const view = await getTroubleshoot(db, eng, id);
  if (!view || (!canTroubleshoot(eng, view.enquiry) && !view.enquiry.troubleshoot)) notFound();
  const { enquiry: e, log, walk: w, timeline } = view;
  const node = w.node;
  const who = e.customerName ?? (e.customerPhone ? formatPhone(e.customerPhone) : 'this customer');
  const optedOut = e.customerPhone ? await isOptedOut(db, eng.id, e.customerPhone) : false;
  const canText = e.phoneKind === 'mobile' && !!e.customerPhone && !optedOut;
  const owner = eng.branding.ownerFirstName || eng.businessName;
  const prog = progress(w);
  const priority = w.path.some((a) => a.step === 'vulnerable' && a.answer !== 'no');
  const bookItOn = isFeatureOn(eng, 'bookIt');
  const ended = isEnd(node);
  const done = log.outcome;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-24">
      <AppHeader title="Troubleshoot" sub={`on the phone with ${who}`} back={{ href: `/inbox/${id}`, label: who }} />
      <div className="px-[18px]">
        {error && <p role="alert" className="mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}

        {!done && (
          <div className="mt-4" data-testid="ts-progress">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[15px] font-bold text-dim">{prog.label}</p>
              {w.path.length > 0 && <form action={backAction.bind(null, id)}><button className="min-h-11 rounded-[12px] border-2 border-steel px-4 font-bold">‹ Back</button></form>}
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-steel" aria-hidden><div className="h-full bg-van" style={{ width: `${Math.round(prog.fraction * 100)}%` }} /></div>
          </div>
        )}

        {priority && !done && (
          <p className="mt-3 rounded-[12px] border-l-4 border-cold bg-white px-3.5 py-2.5 font-bold" data-testid="ts-priority">
            Someone vulnerable – priority. Try to get there today.{bookItOn && <> <Link href={`/inbox/${id}/book`} className="text-van underline">Book today ›</Link></>}
          </p>
        )}

        {done ? (
          <section className="mt-4 rounded-[16px] border-2 border-van bg-white p-3.5" data-testid="ts-outcome">
            <p className="font-cond text-[26px] leading-tight font-bold">{OUTCOME_LABELS[done.kind]}</p>
            {done.note && <p className="mt-1 text-[15.5px]">{done.note}</p>}
            {done.kind === 'unsafe' && <p className="mt-2 font-bold text-alarm">Take a warning notice to the visit.</p>}
            {done.ruledOut.length > 0 && (
              <>
                <p className="mt-2 text-sm font-bold text-dim">Ruled out by phone</p>
                <ul className="ml-5 list-disc text-[15px]">{done.ruledOut.map((r) => <li key={r}>{r}</li>)}</ul>
              </>
            )}
            <form action={restartAction.bind(null, id)} className="mt-3"><button className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold">Start again</button></form>
          </section>
        ) : !ended ? (
          <section className="mt-4" data-testid="ts-step">
            {node.safety && <p className="inline-block rounded-full bg-alarm-soft px-3 py-1 text-sm font-bold text-alarm">Safety first</p>}
            <h2 className="mt-2 font-cond text-[30px] leading-[1.1] font-bold">{node.question}</h2>
            {node.hint && <p className="mt-2 text-[15.5px] text-van-2">{node.hint}</p>}
            <div className="mt-4 grid gap-2.5">
              {ANSWERS.map((a) => (
                <form key={a} action={answerAction.bind(null, id, node.id, a)}>
                  <button className={`h-[58px] w-full rounded-[14px] text-[20px] font-bold ${a === 'unsure' ? 'border-2 border-steel bg-white' : 'bg-van text-white'}`}>{ANSWER_LABELS[a]}</button>
                </form>
              ))}
            </div>
          </section>
        ) : (
          <section className={`mt-4 rounded-[16px] p-3.5 ${node.emergency ? 'bg-alarm-soft' : 'border-2 border-van bg-white'}`} data-testid="ts-end">
            <p className={`font-cond text-[28px] leading-tight font-bold ${node.emergency ? 'text-alarm' : ''}`}>{node.title}</p>
            <p className="mt-1.5 text-[16px] font-bold">{node.say}</p>
          </section>
        )}

        {!done && node.text && <TextBox id={id} node={node.id} canText={canText} optedOut={optedOut} sent={sent === node.id} notSent={sent === 'no'}
          body={customerText(node.id, { customerName: e.customerName, engineerFirst: owner })} />}

        {!done && (ended || gatePassed(w)) && (
          <section className="mt-5 rounded-[16px] bg-white p-3.5" data-testid="ts-finish">
            <h2 className="font-cond text-[22px] font-semibold">{ended ? 'How did it end?' : 'Stop here?'}</h2>
            {OUTCOMES.filter((k) => (ended ? !(k === 'fixed' && node.emergency) : k === 'visit')).map((k) => (
              <form key={k} action={finishAction.bind(null, id, k)} className="mt-2.5">
                {k !== 'visit' && <label className="sr-only" htmlFor={`note-${k}`}>Note</label>}
                {k !== 'visit' && <input id={`note-${k}`} name="note" placeholder={k === 'unsafe' ? 'What you were told (warning note)' : 'Note (optional)'} className="mb-1.5 min-h-11 w-full rounded-[10px] border-2 border-steel px-3 text-base" />}
                <button className={`h-[54px] w-full rounded-[14px] text-[18px] font-bold ${ended && node.suggest === k ? 'bg-primary text-white' : 'border-2 border-steel'}`}>{OUTCOME_LABELS[k]}</button>
              </form>
            ))}
            {ended && !node.emergency && <p className="mt-2 text-sm text-dim">Fixed by phone texts them: “Glad that’s sorted – any problems, just reply here.”</p>}
          </section>
        )}

        {timeline.length > 0 && (
          <section className="mt-6" data-testid="ts-timeline">
            <h2 className="text-sm font-bold text-dim">What happened</h2>
            <ol className="mt-1.5 space-y-1.5">
              {timeline.map((t, i) => (
                <li key={i} className="rounded-[10px] bg-white px-3 py-2 text-[15px]">
                  <span className="text-sm text-dim">{time(t.at)} · {t.who === 'gary' ? 'Text sent' : t.who === 'customer' ? 'They replied' : 'Asked'}</span>
                  <p className="text-van-2">{t.text}</p>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </main>
  );
}

function TextBox({ id, node, body, canText, optedOut, sent, notSent }: { id: string; node: NodeId; body: string; canText: boolean; optedOut: boolean; sent: boolean; notSent: boolean }) {
  if (!canText) {
    return <p className="mt-4 text-[15px] text-dim" data-testid="ts-no-text">{optedOut ? 'They’ve asked for no texts – tell them on the phone.' : 'Can’t text this number – tell them on the phone.'}</p>;
  }
  return (
    <form action={sendTextAction.bind(null, id, node)} className="mt-4 rounded-[16px] bg-white p-3.5" data-testid="ts-text">
      <label htmlFor="ts-body" className="text-sm font-bold text-dim">Text them this (you can change it)</label>
      <textarea id="ts-body" name="body" defaultValue={body} rows={7} maxLength={640} className="mt-1 w-full rounded-[10px] border-2 border-steel p-2.5 text-base leading-snug" />
      <button className="mt-2 h-[52px] w-full rounded-[14px] bg-primary text-[18px] font-bold text-white">Send text</button>
      {sent && <p role="status" className="mt-2 font-bold text-go">Sent ✓</p>}
      {notSent && <p role="status" className="mt-2 font-bold text-alarm">Not sent – tell them on the phone.</p>}
    </form>
  );
}
