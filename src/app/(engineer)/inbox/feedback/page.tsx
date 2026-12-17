import { redirect } from 'next/navigation';
import { QUESTIONS, latestAnswers } from '@/server/feedback';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { saveFeedbackAction } from './actions';
import { AppHeader, AppTabs, moreHub } from '@/components/inbox/tabs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ideas and questions' };

const box = 'w-full rounded-[12px] border-2 border-steel bg-white p-3 text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-van';
const saveBtn = 'min-h-12 rounded-[12px] bg-van px-5 font-semibold text-white active:bg-van-2';

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'feedback')) redirect('/inbox');
  const { saved, error } = await searchParams;
  const answers = await latestAnswers(eng.id);
  const open = QUESTIONS.filter((q) => !answers.has(q.id));
  const done = QUESTIONS.filter((q) => answers.has(q.id));
  const first = eng.branding.ownerFirstName;

  const card = (q: (typeof QUESTIONS)[number]) => {
    const current = answers.get(q.id)?.text;
    return (
      <li key={q.id} id={`q-${q.id}`} className="scroll-mt-20 space-y-3 rounded-[12px] bg-white p-4">
        <div>
          <p className="text-lg font-semibold leading-snug">{q.question}</p>
          <p className="mt-1 text-sm text-dim">{q.why}</p>
        </div>
        {saved === q.id && <p role="status" className="rounded bg-[#e4f1ea] p-2 text-sm font-semibold text-go">Thanks – saved.</p>}
        {q.type === 'choice' ? (
          <div className="grid gap-2">
            {q.options!.map((o) => (
              <form key={o} action={saveFeedbackAction}>
                <input type="hidden" name="kind" value="answer" />
                <input type="hidden" name="questionId" value={q.id} />
                <input type="hidden" name="text" value={o} />
                <button
                  aria-pressed={current === o}
                  className={`min-h-12 w-full rounded-[12px] border-2 px-4 text-left font-semibold ${current === o ? 'border-van bg-van text-white' : 'border-steel bg-white text-van active:bg-enamel'}`}
                >
                  {current === o ? '✓ ' : ''}{o}
                </button>
              </form>
            ))}
          </div>
        ) : (
          <form action={saveFeedbackAction} className="space-y-2">
            <input type="hidden" name="kind" value="answer" />
            <input type="hidden" name="questionId" value={q.id} />
            <label className="sr-only" htmlFor={`a-${q.id}`}>Your answer</label>
            <textarea id={`a-${q.id}`} name="text" rows={3} maxLength={2000} defaultValue={current ?? ''} placeholder={q.hint ?? 'Type your answer'} className={box} />
            <button className={saveBtn}>{current ? 'Update' : 'Save'}</button>
          </form>
        )}
      </li>
    );
  };

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Ideas and questions" back={moreHub(eng)} />
      <div className="space-y-6 px-[18px] py-4">
        <p className="text-van-2">Help shape Plumbers Mate, {first}. Answer what you can – a few words is plenty. Everything here goes straight to Matt and into what gets built next.</p>
        {error && <p role="alert" className="rounded-[10px] bg-alarm-soft p-3 font-semibold text-alarm">{error}</p>}

        <section id="idea" className="scroll-mt-20 space-y-2 rounded-[12px] border-2 border-van bg-white p-4">
          <h2 className="font-cond text-[24px] leading-tight font-bold">Got an idea, or something that annoys you?</h2>
          {saved === 'idea' && <p role="status" className="rounded bg-[#e4f1ea] p-2 text-sm font-semibold text-go">Thanks – Matt will see it.</p>}
          <form action={saveFeedbackAction} className="space-y-2">
            <input type="hidden" name="kind" value="idea" />
            <label className="sr-only" htmlFor="idea-text">Your idea</label>
            <textarea id="idea-text" name="text" rows={3} maxLength={2000} placeholder="e.g. It would save me time if…" className={box} />
            <button className={saveBtn}>Send to Matt</button>
          </form>
        </section>

        {open.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-cond text-[22px] font-semibold text-dim">Still to answer ({open.length})</h2>
            <ul className="space-y-3" data-testid="open-questions">{open.slice(0, 3).map(card)}</ul>
            {open.length > 3 && (
              <details className="group rounded-[12px] bg-white" open={Boolean(saved && open.slice(3).some((q) => q.id === saved))}>
                <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between px-4 font-bold [&::-webkit-details-marker]:hidden">
                  {open.length - 3} more questions <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
                </summary>
                <ul className="space-y-3 p-3 pt-0">{open.slice(3).map(card)}</ul>
              </details>
            )}
          </section>
        )}
        {done.length > 0 && (
          <details className="group rounded-[12px] bg-white" open={Boolean(saved && done.some((q) => q.id === saved))}>
            <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between px-4 font-cond text-[21px] font-semibold [&::-webkit-details-marker]:hidden">
              Answered ({done.length}) – tap to change <span aria-hidden className="font-app text-dim transition-transform group-open:rotate-90">›</span>
            </summary>
            <ul className="space-y-3 p-3 pt-0" data-testid="answered-questions">{done.map(card)}</ul>
          </details>
        )}
      </div>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
