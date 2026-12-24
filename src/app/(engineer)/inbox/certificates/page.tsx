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
import { JobTag } from '@/components/inbox/day-job';
import { contractOf } from '@/server/certificates';
import { startNoticeAction } from './notice-actions';
import { Group, Row, FoldRow, primaryBtn, secondaryBtn, plainBtn } from '@/components/ui/grouped';
import { unfinishedRecords } from '@/server/layout-hubs';
import { CHIPS, inRange, matchesSearch, parseRange } from '@/domain/date-range';
import { systemClock } from '@/domain/time';
import { DateFilter } from '@/components/inbox/date-filter';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gas safety records' };
const STATUS: Record<string, string> = { draft: 'Not finished', sent: 'Sent', paid: 'Sent', void: 'Cancelled' };

/** Assumed: the 10 most recent sent records show; "Show all" (or a search) lists the rest. */
const SHOWN = 10;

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
  // Assumed (AP5): at most 10 rows between the two groups – up to 3 "To finish", the rest "Sent" – then "Show all".
  const shownDrafts = showAll ? drafts : drafts.slice(0, 3);
  const shown = showAll ? done : done.slice(0, SHOWN - shownDrafts.length);
  const todoHref = new Map((await unfinishedRecords(db, eng)).map((u) => [u.id, u]));
  const Item = ({ d }: { d: (typeof docs)[number] }) => {
    const r = gsrFromContent(d.content);
    const todo = todoHref.get(d.id);
    return (
      <Row
        href={todo?.href ?? `/inbox/certificates/${d.id}`}
        title={contractOf(d) ? <span className="flex min-w-0 items-center gap-2"><span className="truncate">{(d.propertyAddress || 'Address to add').split(',')[0]}</span><JobTag tag={contractOf(d)!.name} /></span> : `${(d.propertyAddress || 'Address to add').split(',')[0]} · ${d.customerName}`}
        sub={todo ? `${d.number} · ${todo.missing}` : `${d.number}${r ? ` · ${KIND_LABEL[kindOf(r)]}` : ''}${r?.replaces ? ` · corrects ${r.replaces}` : ''}`}
        value={d.status === 'void' ? <span className="line-through">{STATUS[d.status]}</span> : d.status === 'draft' ? <span className="font-semibold text-alarm">{STATUS[d.status]}</span> : STATUS[d.status]}
      />
    );
  };
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Gas safety records" back={{ href: '/inbox/paperwork', label: 'Paperwork' }}
        right={<Link href="/inbox/certificates/new?from=records" className="flex min-h-11 items-center rounded-[12px] bg-primary px-3.5 font-bold text-van" data-testid="new-record" aria-label="New gas safety record">+ New</Link>} />
      <DateFilter path="/inbox/certificates" chips={CHIPS} state={sp} search="Customer, address or number" compact resultCount={docs.length} active={active} />
      {error && <p role="alert" className="mx-4 mt-4 rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
      {docs.length === 0 && !active && <div className="mx-4 mt-4"><Link href="/inbox/certificates/new?from=records" className={primaryBtn} data-testid="empty-action">Start a gas safety record</Link></div>}
      {drafts.length > 0 && (
        <Group title={`To finish · ${drafts.length}`} testId="drafts-list" footer={shownDrafts.length < drafts.length ? <Link href="/inbox/certificates?all=1" className={plainBtn}>Show all {drafts.length}</Link> : undefined}>
          {shownDrafts.map((d) => <Item key={d.id} d={d} />)}
        </Group>
      )}
      {done.length > 0 && (
        <Group title={active ? `Found · ${done.length}` : 'Sent'} testId="records-list" footer={shown.length < done.length ? <Link href="/inbox/certificates?all=1" className={plainBtn} data-testid="records-all">Show all {done.length}</Link> : undefined}>
          {shown.map((d) => <Item key={d.id} d={d} />)}
        </Group>
      )}
      <Group testId="notices">
        <FoldRow title="Gas warning notices" value={notices.length ? `${notices.length} issued` : 'None yet'}>
          <form action={startNoticeAction.bind(null, null, null)} className="p-3"><button className={secondaryBtn}>Issue a warning notice</button></form>
          <div data-testid="notices-list" className="divide-y divide-steel/70 border-t border-steel/70">
            {notices.map((d) => {
              const n = noticeFromContent(d.content);
              return <Row key={d.id} href={d.status === 'draft' ? `/inbox/certificates/notice/${d.id}` : `/inbox/documents/${d.id}`} title={`${d.number}${n?.classification ? ` · ${n.classification}` : ''}`} sub={`${(d.propertyAddress || 'Address to add').split(',')[0]} · ${d.customerName}`} value={STATUS[d.status]} />;
            })}
          </div>
        </FoldRow>
      </Group>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
