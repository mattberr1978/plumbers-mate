import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { dayLabel } from '@/domain/booking';
import { londonDate, systemClock } from '@/domain/time';
import { allCustomersAz, pickList, propertyAddress, recentCustomerIds } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { listInbox } from '@/server/inbox';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { CustomerSearchBox } from '@/components/inbox/customer-search';
import { Highlight } from '@/components/inbox/highlight';
import { PIPE_BG, pipeTone } from '@/components/inbox/bits';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add a job' };

/** Assumed: the first 3 inbox jobs show; the rest fold away so the customers aren't pushed off the screen. */
const INBOX_SHOWN = 3;
/** Assumed: the 8 most recently used customers come first, above everyone A–Z. */
const RECENT_SHOWN = 8;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
/** The letter a customer sits under in the A–Z list ('#' for anything that doesn't start with a letter). */
const letterOf = (name: string) => { const l = name.trim().charAt(0).toUpperCase(); return LETTERS.includes(l) ? l : '#'; };
const rowCls = 'flex min-h-[52px] items-center gap-3 border-b border-steel bg-white px-4 py-1.5 last:border-b-0';

/**
 * "+ Add a job" on a day: who is it for? Jobs waiting in the inbox first (tap one to book it on this day), then a
 * new customer, then every customer A–Z (or the search). Short rows, so the whole choice fits on a phone or two.
 */
export default async function AddToDayPage({ params, searchParams }: { params: Promise<{ date: string }>; searchParams: Promise<{ q?: string; letter?: string }> }) {
  const { date } = await params;
  const { q, letter: letterParam } = await searchParams;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) notFound();
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'bookIt')) notFound();
  const db = await getDb();
  const label = date === londonDate(systemClock.now()) ? 'today' : dayLabel(date);
  const searching = !!q?.trim();
  const inbox = searching ? [] : await listInbox(db, eng.id, systemClock);
  const customersOn = isFeatureOn(eng, 'paperwork');
  const found = customersOn && searching ? await pickList(db, eng.id, q) : [];
  const all = customersOn && !searching ? await allCustomersAz(db, eng.id) : { customers: [], more: false };
  const recentIds = customersOn && !searching ? await recentCustomerIds(db, eng.id, RECENT_SHOWN) : [];
  const recent = recentIds.map((id) => all.customers.find((c) => c.customer.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
  const present = new Set(all.customers.map((c) => letterOf(c.customer.name)));
  /** The A–Z list opens one letter at a time, so the page never grows with the customer count. */
  const letter = letterParam === 'other' ? '#' : LETTERS.includes(letterParam ?? '') ? letterParam! : null;
  const ofLetter = letter ? all.customers.filter((c) => letterOf(c.customer.name) === letter) : [];
  const letterHref = (l: string) => `/inbox/jobs/day/${date}/add?letter=${l === '#' ? 'other' : l}#az`;
  const newJob = (extra: string) => `/inbox/jobs/new?date=${date}${extra}`;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Add a job" sub={`on ${label}`} back={{ href: `/inbox/jobs/day/${date}`, label: label === 'today' ? 'Today' : label }} />
      <div className="space-y-2 px-[18px] pt-3">
        <Link href={newJob('&new=1')} className="flex min-h-14 items-center justify-center rounded-[12px] bg-van font-cond text-[20px] font-bold text-white" data-testid="add-new-customer">+ New customer</Link>
        {customersOn && <CustomerSearchBox q={q} placeholder="Find a customer – name, street, postcode" />}
      </div>

      {inbox.length > 0 && (
        <section className="pt-3" aria-labelledby="from-inbox">
          <h2 id="from-inbox" className="px-[18px] pb-1 font-cond text-[20px] font-bold">Waiting in your inbox <span className="font-app text-base font-normal text-dim">· tap to book on {label}</span></h2>
          <ul className="border-y border-steel" data-testid="add-from-inbox">
            {inbox.slice(0, INBOX_SHOWN).map((r) => (
              <li key={r.id}>
                <Link href={`/inbox/${r.id}/book?pick=${date}`} className={rowCls}>
                  <span aria-hidden className={`h-8 w-1.5 shrink-0 rounded-full ${PIPE_BG[pipeTone(r.flags, r.urgency)]}`} />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate">{r.name ?? 'No name yet'}</b>
                    <span className="block truncate text-[14.5px] text-dim">{[r.jobLabel, r.areaName ?? r.outcode].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span aria-hidden className="text-dim">›</span>
                </Link>
              </li>
            ))}
          </ul>
          {inbox.length > INBOX_SHOWN && (
            <details className="group" data-testid="add-from-inbox-more">
              <summary className="flex min-h-12 cursor-pointer items-center px-[18px] font-bold text-van underline group-open:hidden">Show all {inbox.length} waiting</summary>
              <ul className="border-b border-steel">
                {inbox.slice(INBOX_SHOWN).map((r) => (
                  <li key={r.id}>
                    <Link href={`/inbox/${r.id}/book?pick=${date}`} className={rowCls}>
                      <span aria-hidden className={`h-8 w-1.5 shrink-0 rounded-full ${PIPE_BG[pipeTone(r.flags, r.urgency)]}`} />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{r.name ?? 'No name yet'}</b>
                        <span className="block truncate text-[14.5px] text-dim">{[r.jobLabel, r.areaName ?? r.outcode].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span aria-hidden className="text-dim">›</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {customersOn && recent.length > 0 && (
        <section className="pt-3" aria-labelledby="recent">
          <h2 id="recent" className="px-[18px] pb-1 font-cond text-[20px] font-bold">Recent customers</h2>
          <ul className="border-y border-steel" data-testid="add-recent-customers">
            {recent.map(({ customer: x, place }) => (
              <li key={x.id}>
                <Link href={newJob(`&customer=${x.id}`)} className={rowCls}>
                  <span className="min-w-0 flex-1"><b className="block truncate">{x.name}</b>{place && <span className="block truncate text-[14.5px] text-dim">{place}</span>}</span>
                  <span aria-hidden className="text-dim">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {customersOn && (
        <section className="pt-3" aria-labelledby="customers">
          <h2 id="customers" className="px-[18px] pb-1 font-cond text-[20px] font-bold">{searching ? `Customers matching “${q!.trim()}”` : letter ? `Customers – ${letter}` : 'Everyone else – tap a letter'}</h2>
          {!searching && all.customers.length > 0 && (
            <nav id="az" aria-label="Show customers by letter" data-testid="add-letter-bar" className="grid scroll-mt-2 grid-cols-9 border-y border-steel bg-white">
              {[...LETTERS, '#'].filter((l) => l !== '#' || present.has('#')).map((l) => present.has(l)
                ? <Link key={l} href={letterHref(l)} aria-current={l === letter ? 'true' : undefined} className={`flex min-h-11 items-center justify-center font-bold ${l === letter ? 'bg-van text-white' : 'text-van'}`}>{l}</Link>
                : <span key={l} aria-hidden data-empty className="flex min-h-11 items-center justify-center text-steel">{l}</span>)}
            </nav>
          )}
          {(searching || letter) && <ul className="border-y border-steel" data-testid="add-pick-customer">
            {searching
              ? found.map(({ customer: x, properties }) => (
                <li key={x.id}>
                  <Link href={newJob(`&customer=${x.id}`)} className={rowCls}>
                    <span className="min-w-0 flex-1"><b className="block truncate"><Highlight text={x.name} q={q} /></b>{properties[0] && <span className="block truncate text-[14.5px] text-dim">{propertyAddress(properties[0])}</span>}</span>
                    <span aria-hidden className="text-dim">›</span>
                  </Link>
                </li>
              ))
              : ofLetter.map(({ customer: x, place }) => (
                <li key={x.id}>
                  <Link href={newJob(`&customer=${x.id}`)} className={rowCls}>
                    <span className="min-w-0 flex-1 truncate"><b>{x.name}</b>{place && <span className="text-[14.5px] text-dim"> · {place}</span>}</span>
                    <span aria-hidden className="text-dim">›</span>
                  </Link>
                </li>
              ))}
          </ul>}
          {searching && found.length === 0 && <p className="px-[18px] pt-2 text-dim">No one matches – tap <b>+ New customer</b>.</p>}
          {!searching && all.customers.length === 0 && <p className="px-[18px] pt-2 text-dim">No customers yet – tap <b>+ New customer</b>.</p>}
          {all.more && letter && <p className="px-[18px] pt-2 text-sm text-dim">Showing the first 300 – search to find anyone else.</p>}
        </section>
      )}
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
