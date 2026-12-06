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

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Everything you’ve sent' };

const STATUS = { paid: "Paid", draft: 'Not sent', sent: 'Sent', void: 'Cancelled' } as const;

export default async function DocumentsPage() {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const [docs, biz] = await Promise.all([listDocuments(db, eng.id), getBusinessDetails(db, eng.id)]);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Everything you’ve sent" sub="Records and invoices, with their private links" back={PLACES.paperwork} />
      <div className="space-y-4 px-[18px] pt-4">
        {!biz && (
          <p className="rounded-[12px] bg-white p-4">First, <Link href="/inbox/settings/business" className="font-bold underline">fill in your business details</Link>. They go at the top of every document.</p>
        )}
        {biz && (
          <form action={sampleAction}><button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Make a sample document</button></form>
        )}
        <ul data-testid="documents-list" className="space-y-2">
          {docs.length === 0 && <li className="text-dim">Nothing here yet.</li>}
          {docs.map((d) => (
            <li key={d.id}>
              <Link href={`/inbox/documents/${d.id}?from=sent`} className="block rounded-[12px] bg-white p-4">
                <span className="flex items-baseline justify-between gap-3"><b className="text-[17px]">{d.number}</b><span className="text-sm text-dim">{STATUS[d.status]}</span></span>
                <span className="block text-dim">{DOCUMENT_TYPES[d.type as DocumentType]?.label ?? d.type} · {d.customerName}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
