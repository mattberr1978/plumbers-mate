import { getDb } from '@/db/client';
import { engineers } from '@/db/schema';
import { featureStates } from '@/server/features';
import { toggleFeature } from './actions';

export const dynamic = 'force-dynamic';

export default async function FeaturesPage() {
  const db = await getDb();
  const engs = await db.select().from(engineers).orderBy(engineers.createdAt);
  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <div>
        <h1 className="text-2xl font-bold">Features</h1>
        <p className="mt-1 text-slate-600">New features start switched on in the demo and off for real engineers. Switch them here, one engineer at a time.</p>
      </div>
      {engs.map((eng) => {
        const states = featureStates(eng);
        return (
          <section key={eng.id} aria-labelledby={`eng-${eng.id}`}>
            <h2 id={`eng-${eng.id}`} className="text-xl font-semibold">{eng.businessName}</h2>
            {states.length === 0 ? (
              <p className="mt-2 text-slate-600">No features behind a switch yet.</p>
            ) : (
              <ul className="mt-3 divide-y rounded-lg border" data-testid="feature-list">
                {states.map((f) => (
                  <li key={f.key} className="flex items-center justify-between gap-4 p-4">
                    <div>
                      <p className="font-semibold">{f.label}</p>
                      <p className="text-sm text-slate-600">{f.description}</p>
                      {!f.overridden && <p className="text-xs text-slate-500">Using the default</p>}
                    </div>
                    <form action={toggleFeature}>
                      <input type="hidden" name="engineerId" value={eng.id} />
                      <input type="hidden" name="key" value={f.key} />
                      <input type="hidden" name="on" value={String(!f.on)} />
                      <button
                        role="switch"
                        aria-checked={f.on}
                        aria-label={`${f.label} for ${eng.businessName}`}
                        className={`min-h-11 min-w-20 rounded-full px-4 font-semibold ${f.on ? 'bg-green-700 text-white' : 'bg-slate-200 text-slate-800'}`}
                      >
                        {f.on ? 'On' : 'Off'}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </main>
  );
}
