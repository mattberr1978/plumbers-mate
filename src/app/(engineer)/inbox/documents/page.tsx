import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { DOCUMENT_TYPES, type DocumentType } from '@/domain/documents';
import { getBusinessDetails } from '@/server/business';
import { listDocuments } from '@/server/documents';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { Group, Row, plainBtn } from '@/components/ui/grouped';
import { PLACES } from '../back';
import { sampleAction } from './actions';
import { CHIPS, inRange, matchesSearch, parseRange } from '@/domain/date-range';
import { systemClock } from '@/domain/time';
import { DateFilter } from '@/components/inbox/date-filter';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Everything you’ve sent' };

const STATUS = { paid: "Paid", draft: 'Not sent', sent: 'Sent', void: 'Cancelled' } as const;

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; q?: string; all?: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const sp = await searchParams;
  const range = parseRange(sp, systemClock.now());
  const [all, biz] = await Promise.all([listDocuments(db, eng.id), getBusinessDetails(db, eng.id)]);
  const docs = all.filter((d) => (!range || inRange(d.createdAt, range)) && matchesSearch([d.customerName, d.propertyAddress, d.number], sp.q ?? ''));
  const active = Boolean(range || sp.q?.trim());
  // Assumed (AP5): "To finish" (up to 3) first, then "Sent" – 10 rows between them, then "Show all" (or a search lists the rest).
  const drafts = docs.filter((d) => d.status === 'draft');
  const sentDocs = docs.filter((d) => d.status !== 'draft');
  const shownDrafts = active || sp.all === '1' ? drafts : drafts.slice(0, 3);
  const shown = active || sp.all === '1' ? sentDocs : sentDocs.slice(0, 10 - shownDrafts.length);
  const item = (d: (typeof docs)[number]) => (
    <Row key={d.id} href={`/inbox/documents/${d.id}?from=sent`} title={d.customerName} sub={`${DOCUMENT_TYPES[d.type as DocumentType]?.label ?? d.type} · ${d.number}`}
      value={d.status === 'draft' ? <span className="font-semibold text-alarm">{STATUS[d.status]}</span> : d.status === 'paid' ? <span className="font-semibold text-go">Paid ✓</span> : STATUS[d.status]} />
  );
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Everything you’ve sent" back={PLACES.paperwork} />
      <DateFilter path="/inbox/documents" chips={CHIPS} state={sp} search="Customer, address or number" compact resultCount={docs.length} active={active} />
      {!biz && (
        <p className="mx-4 mt-4 rounded-[12px] bg-white p-4">First, <Link href="/inbox/settings/business/start" className="font-bold underline">fill in your business details</Link>. They go at the top of every document.</p>
      )}
      {docs.length === 0 && !active && <p className="mx-4 mt-4 px-4 text-dim">Nothing here yet.</p>}
      {drafts.length > 0 && (
        <Group title={`To finish · ${drafts.length}`} footer={shownDrafts.length < drafts.length ? <Link href="/inbox/documents?all=1" className={plainBtn}>Show all {drafts.length}</Link> : undefined}>{shownDrafts.map(item)}</Group>
      )}
      {shown.length > 0 && <Group title={drafts.length ? 'Sent' : undefined} testId="documents-list" footer={shown.length < sentDocs.length ? <Link href="/inbox/documents?all=1" className={plainBtn} data-testid="documents-all">Show all {sentDocs.length}</Link> : undefined}>
        {shown.map(item)}
      </Group>}
      {biz && (
        <form action={sampleAction} className="mx-4 mt-4 px-4"><button className="min-h-11 text-[15px] font-semibold text-dim underline">Make a sample document to see how yours look</button></form>
      )}
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
