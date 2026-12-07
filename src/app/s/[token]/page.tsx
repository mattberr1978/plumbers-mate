import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { getViewerPage } from '@/server/job-viewers';
import { whenLabel } from '@/components/inbox/bits';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Job progress', robots: { index: false, follow: false }, referrer: 'no-referrer' };

const kicker = 'nb-kicker font-nb-head text-[15px] font-semibold tracking-[0.08em] text-nb-dim uppercase';
const card = 'rounded-[12px] border-2 border-nb-ink bg-tag p-4 shadow-hard';

/** L4: a read-only progress page for a landlord, agent, council, homeowner, solicitor or estate agent. A wrong, removed or expired link all look the same. */
export default async function ViewerPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await getViewerPage(await getDb(), token, systemClock);
  if (!page) {
    return (
      <main data-site className="nb-paper min-h-dvh font-nb-body text-[17px] text-nb-ink">
        <div className="mx-auto max-w-md p-5 pt-10">
          <h1 className="font-nb-head text-[34px] leading-none font-extrabold uppercase">This link has expired</h1>
          <p className="mt-3">Ask the engineer who sent it for a new one.</p>
        </div>
      </main>
    );
  }
  return (
    <main data-site className="nb-paper min-h-dvh font-nb-body text-[17px] leading-[27px] text-nb-ink">
      <div className="mx-auto max-w-md space-y-5 p-5">
        <header>
          <p className={kicker}>{page.businessName} · for {page.viewerName} ({page.roleLabel})</p>
          <h1 className="mt-2 font-nb-head text-[38px] leading-none font-extrabold uppercase">Job progress</h1>
          {page.where && <p className="mt-2 text-[19px] font-bold" data-testid="viewer-where">{page.where}</p>}
        </header>

        <section className={card}>
          <h2 className={kicker}>How it’s going</h2>
          <ol className="mt-2 space-y-2" data-testid="viewer-timeline">
            {page.timeline.map((s, i) => (
              <li key={i} className={`flex items-baseline justify-between gap-3 ${s.at ? 'font-bold' : 'text-nb-dim'}`}>
                <span>{s.at ? '✓' : '○'} {s.label}</span>
                {s.at && <span className="text-[15px] font-normal text-nb-dim">{whenLabel(s.at)}</span>}
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h2 className={kicker}>Certificates</h2>
          {page.documents.length === 0 ? <p className="mt-2 text-nb-dim">None issued yet.</p> : (
            <ul className="mt-2 space-y-2" data-testid="viewer-documents">
              {page.documents.map((d) => (
                <li key={d.id}><a href={`/s/${token}/doc/${d.id}`} target="_blank" className="flex min-h-12 items-center rounded-[12px] border-2 border-nb-ink bg-white px-3 font-bold underline">{d.label} {d.number}</a></li>
              ))}
            </ul>
          )}
        </section>

        {page.photoKeys.length > 0 && (
          <section>
            <h2 className={kicker}>Photos</h2>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {page.photoKeys.map((k) => <a key={k} href={`/s/${token}/file/${k}`} target="_blank"><img src={`/s/${token}/file/${k}`} alt="Job photo" className="aspect-square w-full rounded-[10px] border-2 border-nb-ink object-cover" /></a>)}
            </div>
          </section>
        )}

        {page.prices.length > 0 && (
          <section className={card}>
            <h2 className={kicker}>Invoice</h2>
            <ul className="mt-2 space-y-1" data-testid="viewer-prices">
              {page.prices.map((p) => <li key={p.number} className="flex justify-between gap-3 font-bold"><span>{p.number}</span><span>{p.total} · {p.status}</span></li>)}
            </ul>
          </section>
        )}

        {page.tenant && (
          <section className={card}>
            <h2 className={kicker}>Contact at the property</h2>
            <p className="mt-2 font-bold" data-testid="viewer-tenant">{page.tenant}</p>
          </section>
        )}

        <footer className="pt-4 pb-8 text-center text-[15px] text-nb-dim">
          <a href={`/?ref=${encodeURIComponent(page.engineerSlug)}`} className="underline">Shared by {page.businessName} using Plumbers Mate</a>
        </footer>
      </div>
    </main>
  );
}
