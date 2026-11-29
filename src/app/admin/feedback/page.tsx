import { listFeedback } from '@/server/feedback';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Feedback' };

export default async function AdminFeedbackPage() {
  const all = await listFeedback();
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Questions & ideas from engineers</h1>
        <p className="mt-1 text-slate-600">Newest first. The planner agent reads these each Saturday and proposes backlog changes in a pull request.</p>
      </div>
      {all.length === 0 ? (
        <p className="text-slate-600">Nothing yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border" data-testid="feedback-list">
          {all.map((f) => (
            <li key={f.id} className="space-y-1 p-4">
              <p className="text-xs text-slate-500">
                {new Date(f.createdAt).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' })} · {f.engineerName} · {f.kind === 'idea' ? 'Idea' : 'Answer'} · {f.id}
              </p>
              {f.question && <p className="text-sm font-semibold text-slate-700">{f.question}</p>}
              <p className="whitespace-pre-wrap">{f.text}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
