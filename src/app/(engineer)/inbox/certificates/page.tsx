import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { KIND_LABEL, gsrFromContent, kindOf } from '@/domain/gsr';
import { listRecords } from '@/server/certificates';
import { listNotices } from '@/server/notices';
import { noticeFromContent } from '@/domain/warning';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { startNoticeAction } from './notice-actions';
import { bigBtn } from './fields';
import { CHIPS, inRange, matchesSearch, parseRange } from '@/domain/date-range';
import { systemClock } from '@/domain/time';
import { DateFilter } from '@/components/inbox/date-filter';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gas safety records' };
const STATUS: Record<string, string> = { draft: 'Not finished', sent: 'Sent', paid: 'Sent', void: 'Cancelled' };

/** Assumed: the 10 most recent sent records show; "Show all" (or a search) lists the rest. */
const SHOWN = 10;
const row = 'flex min-h-[60px] items-center gap-3 border-b border-steel px-4 py-2 last:border-b-0';

export default async function CertificatesPage({ searchParams }: { searchParams: Promise<{ error?: string; range?: string; from?: string; to?: string; q?: string; all?: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const sp = await searchParams;
  const { error } = sp;
  const range = parseRange(sp, systemClock.now());
  const db = await getDb();
  const [allDocs, notices] = await Promise.all([listRecords(db, eng.id), listNotices(db, eng.id)]);
  const docs = allDocs.filter((d) => (!range || inRange(d.createdAt, range)) && matchesSearch([d.customerName, d.propertyAddress, d.number], sp.q ?? ''));
  const active = Boolean(range || sp.q?.trim());
  const drafts = docs.filter((d) => d.status === 'draft');
  const done = docs.filter((d) => d.status !== 'draft');
  const showAll = active || sp.all === '1';
  const shown = showAll ? done : done.slice(0, SHOWN);
  const Item = ({ d }: { d: (typeof docs)[number] }) => {
    const r = gsrFromContent(d.content);
    return (
      <li>
        <Link href={`/inbox/certificates/${d.id}`} className={row}>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2"><b className="text-[17px]">{d.number}</b><span className="truncate text-[14px] text-dim">{r ? KIND_LABEL[kindOf(r)] : ''}{r?.replaces ? ` · corrects ${r.replaces}` : ''}</span></span>
            <span className="block truncate text-[15px] text-van-2">{(d.propertyAddress || 'Address to add').split(',')[0]} · {d.customerName}</span>
          </span>
          <span className={`shrink-0 text-[14px] ${d.status === 'void' ? 'text-dim line-through' : 'text-dim'}`}>{STATUS[d.status]}</span>
          <span aria-hidden className="text-dim">›</span>
        </Link>
      </li>
    );
  };
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Gas safety records" sub="Landlord (CP12), homeowner and boiler service" back={{ href: '/inbox/paperwork', label: 'Paperwork' }}
        right={<Link href="/inbox/certificates/new?from=records" className="flex min-h-11 items-center rounded-[12px] bg-primary px-3.5 font-bold text-van" data-testid="new-record" aria-label="New gas safety record">+ New</Link>} />
      <DateFilter path="/inbox/certificates" chips={CHIPS} state={sp} search="Customer, address or number" resultCount={docs.length} active={active} />
      <div className="space-y-4 px-[10px] pt-3">
        {error && <p role="alert" className="rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
        {docs.length === 0 && !active && <Link href="/inbox/certificates/new?from=records" className={`${bigBtn} mx-2 bg-van text-white`} data-testid="empty-action">Start a gas safety record</Link>}
        {drafts.length > 0 && (
          <section aria-labelledby="drafts">
            <h2 id="drafts" className="px-2 pb-1.5 font-cond text-[20px] font-bold">Not finished · {drafts.length}</h2>
            <ul className="overflow-hidden rounded-[14px] border-2 border-ochre bg-white" data-testid="drafts-list">{drafts.map((d) => <Item key={d.id} d={d} />)}</ul>
          </section>
        )}
        {done.length > 0 && (
          <section aria-labelledby="sent">
            <h2 id="sent" className="px-2 pb-1.5 font-cond text-[20px] font-bold">{active ? `Found · ${done.length}` : 'Sent'}</h2>
            <ul data-testid="records-list" className="overflow-hidden rounded-[14px] bg-white">{shown.map((d) => <Item key={d.id} d={d} />)}</ul>
            {shown.length < done.length && <Link href="/inbox/certificates?all=1" className="flex min-h-12 items-center px-2 font-bold text-van underline" data-testid="records-all">Show all {done.length}</Link>}
          </section>
        )}
        <details className="group overflow-hidden rounded-[14px] bg-white" data-testid="notices">
          <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden">
            <span className="flex-1"><b className="block text-[17px]">Gas warning notices</b><span className="text-[14.5px] text-dim">{notices.length ? `${notices.length} issued` : 'None yet'} · issue one for an unsafe appliance</span></span>
            <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
          </summary>
          <div className="space-y-2 border-t border-steel p-3">
            <form action={startNoticeAction.bind(null, null, null)}><button className={`${bigBtn} border-2 border-alarm text-alarm`}>Issue a warning notice</button></form>
            <ul data-testid="notices-list">
              {notices.map((d) => {
                const n = noticeFromContent(d.content);
                return (
                  <li key={d.id}>
                    <Link href={d.status === 'draft' ? `/inbox/certificates/notice/${d.id}` : `/inbox/documents/${d.id}`} className={row}>
                      <span className="min-w-0 flex-1"><b className="block">{d.number}{n?.classification ? ` · ${n.classification}` : ''}</b><span className="block truncate text-[15px] text-dim">{(d.propertyAddress || 'Address to add').split(',')[0]} · {d.customerName}</span></span>
                      <span className="text-[14px] text-dim">{STATUS[d.status]}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
