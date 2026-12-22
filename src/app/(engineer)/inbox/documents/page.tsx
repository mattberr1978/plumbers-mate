import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { DOCUMENT_TYPES, type DocumentType } from '@/domain/documents';
import { getBusinessDetails } from '@/server/business';
import { listDocuments } from '@/server/documents';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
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
  // Assumed: the 12 most recent show; "Show all" or a search lists the rest.
  const shown = active || sp.all === '1' ? docs : docs.slice(0, 12);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Everything you’ve sent" sub="Records and invoices, with their private links" back={PLACES.paperwork} />
      <DateFilter path="/inbox/documents" chips={CHIPS} state={sp} search="Customer, address or number" resultCount={docs.length} active={active} />
      <div className="space-y-3 px-[10px] pt-3">
        {!biz && (
          <p className="rounded-[12px] bg-white p-4">First, <Link href="/inbox/settings/business/start" className="font-bold underline">fill in your business details</Link>. They go at the top of every document.</p>
        )}
        {docs.length === 0 && !active && <p className="px-2 text-dim">Nothing here yet.</p>}
        <ul data-testid="documents-list" className="overflow-hidden rounded-[14px] bg-white">
          {shown.map((d) => (
            <li key={d.id}>
              <Link href={`/inbox/documents/${d.id}?from=sent`} className="flex min-h-[60px] items-center gap-3 border-b border-steel px-4 py-2 last:border-b-0">
                <span className="min-w-0 flex-1"><b className="block text-[17px]">{d.number}</b><span className="block truncate text-[15px] text-dim">{DOCUMENT_TYPES[d.type as DocumentType]?.label ?? d.type} · {d.customerName}</span></span>
                <span className="shrink-0 text-[14px] text-dim">{STATUS[d.status]}</span>
                <span aria-hidden className="text-dim">›</span>
              </Link>
            </li>
          ))}
        </ul>
        {shown.length < docs.length && <Link href="/inbox/documents?all=1" className="flex min-h-12 items-center px-2 font-bold text-van underline" data-testid="documents-all">Show all {docs.length}</Link>}
        {biz && (
          <form action={sampleAction} className="px-2"><button className="min-h-11 text-[15px] font-semibold text-dim underline">Make a sample document to see how yours look</button></form>
        )}
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
