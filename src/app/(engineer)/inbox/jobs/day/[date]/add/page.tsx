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
import { FoldRow, Group, Row, secondaryBtn } from '@/components/ui/grouped';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Add a job' };

/** Assumed: the first 3 inbox jobs show; the rest fold away so the customers aren't pushed off the screen. */
const INBOX_SHOWN = 3;
/** Assumed: the 8 most recently used customers come first, above everyone A–Z. */
const RECENT_SHOWN = 8;
/** AP7, Assumed: 5 of them show; the other 3 fold away so A–Z stays on the first screen and a half. */
const RECENT_OPEN = 5;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
/** The letter a customer sits under in the A–Z list ('#' for anything that doesn't start with a letter). */
const letterOf = (name: string) => { const l = name.trim().charAt(0).toUpperCase(); return LETTERS.includes(l) ? l : '#'; };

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

  const inboxRow = (r: (typeof inbox)[number]) => (
    <Row key={r.id} href={`/inbox/${r.id}/book?pick=${date}`} lead={<span className={`h-8 w-1.5 rounded-full ${PIPE_BG[pipeTone(r.flags, r.urgency)]}`} />}
      title={r.name ?? 'No name yet'} sub={[r.jobLabel, r.areaName ?? r.outcode].filter(Boolean).join(' · ')} />
  );
  const recentRow = ({ customer: x, place }: (typeof recent)[number]) => <Row key={x.id} href={newJob(`&customer=${x.id}`)} title={x.name} sub={place ?? undefined} />;
  const list = 'divide-y divide-steel/70';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-24">
      <AppHeader title="Add a job" sub={`on ${label}`} back={{ href: `/inbox/jobs/day/${date}`, label: label === 'today' ? 'Today' : label }} />
      <div className="space-y-2 px-4 pt-4">
        <Link href={newJob('&new=1')} className={secondaryBtn} data-testid="add-new-customer">+ New customer</Link>
        {customersOn && <CustomerSearchBox q={q} placeholder="Find a customer – name, street, postcode" />}
      </div>

      {inbox.length > 0 && (
        <Group title="Waiting in your inbox">
          <div className={list} data-testid="add-from-inbox">{inbox.slice(0, INBOX_SHOWN).map(inboxRow)}</div>
          {inbox.length > INBOX_SHOWN && (
            <FoldRow testId="add-from-inbox-more" title={`Show all ${inbox.length} waiting`}>
              <div className={list}>{inbox.slice(INBOX_SHOWN).map(inboxRow)}</div>
            </FoldRow>
          )}
        </Group>
      )}

      {customersOn && recent.length > 0 && (
        <Group title="Recent">
          <div className={list} data-testid="add-recent-customers">{recent.slice(0, RECENT_OPEN).map(recentRow)}</div>
          {recent.length > RECENT_OPEN && (
            <FoldRow testId="add-recent-more" title={`${recent.length - RECENT_OPEN} more`}>
              <div className={list}>{recent.slice(RECENT_OPEN).map(recentRow)}</div>
            </FoldRow>
          )}
        </Group>
      )}

      {customersOn && (
        <Group title={searching ? `Matching “${q!.trim()}”` : letter ? `Everyone – ${letter}` : 'Everyone – tap a letter'}
          footer={searching && found.length === 0 ? <>No one matches – tap <b>+ New customer</b>.</> : !searching && all.customers.length === 0 ? <>No customers yet – tap <b>+ New customer</b>.</> : all.more && letter ? 'Showing the first 300 – search to find anyone else.' : undefined}>
          {!searching && all.customers.length > 0 && (
            <nav id="az" aria-label="Show customers by letter" data-testid="add-letter-bar" className="grid scroll-mt-2 grid-cols-9">
              {[...LETTERS, '#'].filter((l) => l !== '#' || present.has('#')).map((l) => present.has(l)
                ? <Link key={l} href={letterHref(l)} aria-current={l === letter ? 'true' : undefined} className={`flex min-h-11 items-center justify-center text-[17px] font-semibold ${l === letter ? 'rounded-full bg-van text-white' : 'text-cold-ink'}`}>{l}</Link>
                : <span key={l} aria-hidden data-empty className="flex min-h-11 items-center justify-center text-[17px] text-steel">{l}</span>)}
            </nav>
          )}
          {(searching || letter) && (
            <div className={list} data-testid="add-pick-customer">
              {searching
                ? found.map(({ customer: x, properties }) => <Row key={x.id} href={newJob(`&customer=${x.id}`)} title={<b className="font-semibold"><Highlight text={x.name} q={q} /></b>} sub={properties[0] ? propertyAddress(properties[0]) : undefined} />)
                : ofLetter.map(({ customer: x, place }) => <Row key={x.id} href={newJob(`&customer=${x.id}`)} title={<b className="font-semibold">{x.name}</b>} sub={place ?? undefined} />)}
            </div>
          )}
        </Group>
      )}
      <AppTabs eng={eng} active="jobs" />
    </main>
  );
}
