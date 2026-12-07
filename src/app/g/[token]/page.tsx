import { getDb } from '@/db/client';
import { JOB_LABELS } from '@/domain/jobs';
import type { JobType } from '@/domain/types';
import { systemClock } from '@/domain/time';
import { getGuestPage } from '@/server/guests';
import { whenLabel } from '@/components/inbox/bits';
import GuestForm from './form';
import { guestTaskAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your job', robots: { index: false, follow: false }, referrer: 'no-referrer' };

const kicker = 'nb-kicker font-nb-head text-[15px] font-semibold tracking-[0.08em] text-nb-dim uppercase';
const card = 'rounded-[12px] border-2 border-nb-ink bg-tag p-4 shadow-hard';

/** L1: another trade's page for one of Gary's jobs. A wrong, removed or expired link all look the same. */
export default async function GuestJobPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await getGuestPage(await getDb(), token, systemClock);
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
  const file = (k: string) => `/g/${token}/file/${k}`;
  return (
    <main data-site className="nb-paper min-h-dvh font-nb-body text-[17px] leading-[27px] text-nb-ink">
      <div className="mx-auto max-w-md space-y-5 p-5">
        <header>
          <p className={kicker}>{page.businessName} · for {page.guestName} ({page.trade})</p>
          <h1 className="mt-2 font-nb-head text-[38px] leading-none font-extrabold uppercase">{page.jobType ? JOB_LABELS[page.jobType as JobType] : 'Job'}</h1>
          {page.where && <p className="mt-2 text-[19px] font-bold" data-testid="guest-where">{page.where}</p>}
          {page.done && <p className="mt-2 inline-block rounded-[8px] bg-safe px-2.5 py-0.5 font-bold text-white">Your part: done ✓</p>}
        </header>

        {page.note && (
          <section className={card}>
            <h2 className={kicker}>{page.ownerFirstName}’s note for you</h2>
            <p className="mt-2 text-[19px] font-bold whitespace-pre-wrap" data-testid="guest-note">{page.note}</p>
          </section>
        )}
        {page.defect && (
          <section className={card}>
            <h2 className={kicker}>The job</h2>
            <p className="mt-2 whitespace-pre-wrap">{page.defect}</p>
          </section>
        )}
        {page.photoKeys.length > 0 && (
          <section>
            <h2 className={kicker}>Photos</h2>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {page.photoKeys.map((k) => <a key={k} href={file(k)} target="_blank"><img src={file(k)} alt="Job photo" className="aspect-square w-full rounded-[10px] border-2 border-nb-ink object-cover" /></a>)}
            </div>
          </section>
        )}

        {page.tasks.length > 0 && (
          <section>
            <h2 className={kicker}>Your tasks</h2>
            <ul className="mt-2 space-y-2" data-testid="guest-tasks">
              {page.tasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 rounded-[12px] border-2 border-nb-ink bg-white p-3">
                  <span className={`font-bold ${t.done ? 'text-nb-dim line-through' : ''}`}>{t.title}</span>
                  <form action={guestTaskAction.bind(null, token, t.id, !t.done)}>
                    <button className="min-h-12 rounded-[12px] border-2 border-nb-ink px-4 font-bold">{t.done ? 'Done ✓ (undo)' : 'Tick it off'}</button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h2 className={kicker}>Updates</h2>
          {page.updates.length === 0 ? <p className="mt-2 text-nb-dim">No updates yet.</p> : (
            <ul className="mt-2 space-y-2.5" data-testid="guest-updates">
              {page.updates.map((u, i) => (
                <li key={i} className={`rounded-[12px] border-2 border-nb-ink p-3 ${u.mine ? 'bg-tag' : 'bg-white'}`}>
                  <p className="text-[15px] text-nb-dim"><b className="text-nb-ink">{u.mine ? 'You' : u.who}</b> · {whenLabel(u.at)}</p>
                  {u.text && <p className="mt-1 whitespace-pre-wrap">{u.text}</p>}
                  {u.photoKeys.length > 0 && (
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {u.photoKeys.map((k) => <a key={k} href={file(k)} target="_blank"><img src={file(k)} alt="Update photo" className="aspect-square w-full rounded-[8px] object-cover" /></a>)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={card}>
          <GuestForm token={token} first={page.ownerFirstName} photosLeft={page.photosLeft} done={page.done} />
        </section>

        <footer className="pt-4 pb-8 text-center text-[15px] text-nb-dim">
          <a href={`/?ref=${encodeURIComponent(page.engineerSlug)}&src=job_link`} className="underline">Shared by {page.businessName} using Plumbers Mate</a>
        </footer>
      </div>
    </main>
  );
}
