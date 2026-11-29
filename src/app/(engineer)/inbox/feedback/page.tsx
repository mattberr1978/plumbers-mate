import Link from 'next/link';
import { redirect } from 'next/navigation';
import { QUESTIONS, latestAnswers } from '@/server/feedback';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { saveFeedbackAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Questions & ideas' };

const box = 'w-full rounded-lg border border-slate-300 bg-white p-3 text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900';
const saveBtn = 'min-h-12 rounded-lg bg-slate-900 px-5 font-semibold text-white active:bg-slate-700';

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
      <li key={q.id} id={`q-${q.id}`} className="scroll-mt-20 space-y-3 rounded-xl bg-white p-4 shadow-sm">
        <div>
          <p className="text-lg font-semibold leading-snug">{q.question}</p>
          <p className="mt-1 text-sm text-slate-500">{q.why}</p>
        </div>
        {saved === q.id && <p role="status" className="rounded bg-green-50 p-2 text-sm font-semibold text-green-800">Thanks – saved.</p>}
        {q.type === 'choice' ? (
          <div className="grid gap-2">
            {q.options!.map((o) => (
              <form key={o} action={saveFeedbackAction}>
                <input type="hidden" name="kind" value="answer" />
                <input type="hidden" name="questionId" value={q.id} />
                <input type="hidden" name="text" value={o} />
                <button
                  aria-pressed={current === o}
                  className={`min-h-12 w-full rounded-lg border px-4 text-left font-semibold ${current === o ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-900 active:bg-slate-100'}`}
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
    <main className="mx-auto min-h-dvh max-w-lg bg-slate-50 pb-12">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-slate-900 px-4 py-3 text-white">
        <h1 className="text-lg font-bold">Questions & ideas</h1>
        <Link href="/inbox" className="text-sm text-slate-300 underline">Back to inbox</Link>
      </header>
      <div className="space-y-6 p-4">
        <p className="text-slate-700">Help shape Plumbers Mate, {first}. Answer what you can – a few words is plenty. Everything here goes straight to Matt and into what gets built next.</p>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 font-semibold text-red-800">{error}</p>}

        <section id="idea" className="scroll-mt-20 space-y-2 rounded-xl border-2 border-slate-900 bg-white p-4">
          <h2 className="text-lg font-semibold">Got an idea, or something that annoys you?</h2>
          {saved === 'idea' && <p role="status" className="rounded bg-green-50 p-2 text-sm font-semibold text-green-800">Thanks – Matt will see it.</p>}
          <form action={saveFeedbackAction} className="space-y-2">
            <input type="hidden" name="kind" value="idea" />
            <label className="sr-only" htmlFor="idea-text">Your idea</label>
            <textarea id="idea-text" name="text" rows={3} maxLength={2000} placeholder="e.g. It would save me time if…" className={box} />
            <button className={saveBtn}>Send to Matt</button>
          </form>
        </section>

        {open.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-semibold text-slate-600">Still to answer ({open.length})</h2>
            <ul className="space-y-3" data-testid="open-questions">{open.map(card)}</ul>
          </section>
        )}
        {done.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-semibold text-slate-600">Answered – tap to change</h2>
            <ul className="space-y-3" data-testid="answered-questions">{done.map(card)}</ul>
          </section>
        )}
      </div>
    </main>
  );
}
