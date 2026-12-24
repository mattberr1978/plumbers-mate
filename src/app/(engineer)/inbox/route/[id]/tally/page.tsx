import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { dayLabel } from '@/domain/booking';
import { money } from '@/domain/contract-pay';
import { callLink } from '@/domain/phone-apps';
import { finishedText, portalText } from '@/domain/tally';
import { londonDate, systemClock } from '@/domain/time';
import { requireEngineer } from '@/server/session';
import { listHome } from '@/server/today';
import { callersWaiting, getTally } from '@/server/tally';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { BusyButton } from '@/components/inbox/busy-button';
import { FoldRow, Group, Row, StaticRow, secondaryBtn } from '@/components/ui/grouped';
import { CopyTally } from './copy-tally';
import { finishEarlyAction, undoMoveAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your day' };

const short = (a: string) => a.split(',').slice(0, 2).join(',');

function Total({ n, label, tone = 'text-van' }: { n: number; label: string; tone?: string }) {
  return <div className="flex-1 py-3 text-center"><b className={`block font-cond text-[40px] leading-none ${tone}`}>{n}</b><span className="text-[15px] text-dim">{label}</span></div>;
}

/** The end of the day: what got done, what it should pay, copy it for the contractor's portal, then who to ring back. */
export default async function TallyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const eng = await requireEngineer();
  const db = await getDb();
  const view = await getTally(db, eng, id, systemClock);
  if (!view) notFound();
  const { tally: t, contract, moved, toMove, moveTo } = view;
  const callers = await callersWaiting(db, eng, systemClock, 3);
  const when = t.day === londonDate(systemClock.now()) ? 'Today' : dayLabel(t.day);
  const stopHref = (sid: string) => `/inbox/route/${id}/stop/${sid}`;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Your day" sub={[when, t.title].filter(Boolean).join(' · ')} back={{ href: `/inbox/route/${id}`, label: 'The list' }} />

      <section className="mx-4 mt-2 rounded-[12px] bg-white" data-testid="tally-totals" aria-label="Totals">
        <div className="flex divide-x divide-hairline">
          <Total n={t.done.length} label="done" tone="text-go" />
          <Total n={t.noAccess.length} label="no access" />
          <Total n={t.notDone.length} label="not done" />
        </div>
        {t.pay && (
          <div className="flex items-center justify-between gap-3 border-t border-hairline px-4 py-3" data-testid="tally-pay">
            <span className="text-[17px] font-semibold">Should pay<span className="block text-[15px] font-normal text-dim">{t.pay.cisRate ? `${money(t.pay.gross)} before ${t.pay.cisRate}% CIS` : 'No CIS taken'}</span></span>
            <b className="font-cond text-[34px] leading-none text-go">{money(t.pay.net)}</b>
          </div>
        )}
        {t.ratesMissing && contract && <div className="border-t border-hairline"><Row testId="add-rates" href={`/inbox/contracts/${contract.id}?rates=1#rates`} title="Add your rates" sub="Then this shows what the day should pay" /></div>}
      </section>

      <CopyTally text={portalText(t)} title={`${dayLabel(t.day)}${t.title ? ` – ${t.title}` : ''}`} csvHref={`/inbox/route/${id}/export`} />

      {t.notDone.length > 0 && (
        <Group title="Not done" testId="tally-not-done">
          {moved && (
            <StaticRow testId="moved" title={`${moved.count} moved to ${dayLabel(moved.day)} ✓`} sub={<Link href={`/inbox/route/${moved.dayId}`} className="inline-flex min-h-8 items-center font-semibold text-cold-ink">See that list</Link>}
              value={<form action={undoMoveAction.bind(null, id, 'tally')}><BusyButton className="min-h-11 px-2 text-[17px] font-semibold text-cold-ink">Undo</BusyButton></form>} />
          )}
          {toMove > 0 && (
            <form action={finishEarlyAction.bind(null, id)} className="p-4">
              <BusyButton className={secondaryBtn} data-testid="finish-early">{`Finish early: move ${toMove} to ${dayLabel(moveTo)}`}</BusyButton>
              <p className="pt-2 text-[15px] text-dim">They still show as not done on this day’s results.</p>
            </form>
          )}
          <FoldRow title={`See ${t.notDone.length === 1 ? 'it' : 'them'}`} count={t.notDone.length}>
            <ul className="divide-y divide-hairline">{t.notDone.map((s) => <li key={s.id}><Row href={stopHref(s.id)} title={short(s.address)} sub={s.ref ? `Job ${s.ref}` : undefined} /></li>)}</ul>
          </FoldRow>
        </Group>
      )}

      {callers.count > 0 && (
        <Group title="Ring back" testId="ring-back">
          {callers.top.map((c) => {
            const tel = c.phone ? callLink(c.phone) : null;
            const name = c.name ?? (c.phoneKind === 'withheld' ? 'Number withheld' : c.jobLabel);
            const gas = c.flags.includes('gas_smell');
            return (
              <div key={c.id} className="flex items-center gap-2 pr-4">
                <Link href={`/inbox/${c.id}`} className="min-w-0 flex-1 py-2.5 pl-4 active:bg-enamel">
                  <span className="block truncate text-[17px] leading-snug font-semibold">{name}</span>
                  <span className={`block truncate text-[15px] leading-snug ${gas ? 'font-semibold text-alarm' : 'text-dim'}`}>{gas ? 'Gas smell – ring first' : [c.name || c.phoneKind === 'withheld' ? c.jobLabel : null, c.areaName ?? c.outcode].filter(Boolean).join(' · ')}</span>
                </Link>
                {tel && <a href={tel} aria-label={`Call ${name}`} className="flex min-h-11 items-center rounded-[12px] bg-enamel px-5 text-[17px] font-semibold text-van active:opacity-80">Call</a>}
              </div>
            );
          })}
          <Row href="/inbox" title={callers.count > callers.top.length ? `See all ${callers.count}` : 'See all'} />
        </Group>
      )}

      {t.groups.length > 0 && (
        <Group title="Done, by job" testId="tally-groups">
          {t.groups.map((g) => <StaticRow key={g.jobType} title={g.label} value={<span className="text-[17px] text-van">{g.done}{t.pay ? <> · <b>{money(g.pence)}</b></> : null}</span>} />)}
          {!!t.pay?.noAccess && <StaticRow title="No access" value={<span className="text-[17px] text-van">{t.noAccess.length} · <b>{money(t.pay.noAccess)}</b></span>} />}
        </Group>
      )}

      {t.noAccess.length > 0 && (
        <Group title="No access" testId="tally-no-access" footer="Tap one to add a reason or a photo.">
          {t.noAccess.map((s) => <Row key={s.id} href={`${stopHref(s.id)}?na=1`} title={short(s.address)} sub={[s.reason, s.ref && `Job ${s.ref}`].filter(Boolean).join(' · ')} value={finishedText(s.finishedAt, t.day)} />)}
        </Group>
      )}
      <AppTabs eng={eng} active={listHome(eng, t.day, londonDate(systemClock.now()), when).tab} />
    </main>
  );
}
