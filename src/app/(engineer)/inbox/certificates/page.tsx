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

export default async function CertificatesPage({ searchParams }: { searchParams: Promise<{ error?: string; range?: string; from?: string; to?: string; q?: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const sp = await searchParams;
  const { error } = sp;
  const range = parseRange(sp, systemClock.now());
  const db = await getDb();
  const [allDocs, notices] = await Promise.all([listRecords(db, eng.id), listNotices(db, eng.id)]);
  const docs = allDocs.filter((d) => (!range || inRange(d.createdAt, range)) && matchesSearch([d.customerName, d.propertyAddress, d.number], sp.q ?? ''));
  const active = Boolean(range || sp.q?.trim());
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Gas safety records" sub="Landlord (CP12), homeowner and boiler service records" back={{ href: '/inbox/paperwork', label: 'Paperwork' }} />
      <DateFilter path="/inbox/certificates" chips={CHIPS} state={sp} search="Customer, address or number" resultCount={docs.length} active={active} />
      <div className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
        <Link href="/inbox/certificates/new?from=records" className={`${bigBtn} bg-van text-white`}>New gas safety record</Link>
        <p className="text-dim">Landlord, homeowner and boiler service records. You’ll pick who it’s for first, so their details fill in for you.</p>
        <ul data-testid="records-list" className="space-y-2">
          {docs.length === 0 && !active && <li><Link href="/inbox/certificates/new?from=records" className="flex min-h-14 items-center justify-center rounded-[12px] border-2 border-van font-bold text-van" data-testid="empty-action">Start a gas safety record</Link></li>}
          {docs.map((d) => (
            <li key={d.id}>
              <Link href={`/inbox/certificates/${d.id}`} className="block rounded-[12px] bg-white p-4">
                <span className="flex items-baseline justify-between gap-3"><b className="text-[17px]">{d.number}</b><span className="text-sm text-dim">{STATUS[d.status]}</span></span>
                <span className="block text-sm text-dim">{gsrFromContent(d.content) ? KIND_LABEL[kindOf(gsrFromContent(d.content)!)] : ''}</span>
                <span className="block text-dim">{d.propertyAddress || 'Address to add'} · {d.customerName}</span>
                {gsrFromContent(d.content)?.replaces && <span className="block text-sm text-dim">Corrects {gsrFromContent(d.content)!.replaces}</span>}
              </Link>
            </li>
          ))}
        </ul>
        <h2 className="pt-4 text-lg font-bold">Gas warning notices</h2>
        <form action={startNoticeAction.bind(null, null, null)}><button className={`${bigBtn} border-2 border-alarm text-alarm`}>Issue a warning notice</button></form>
        <ul data-testid="notices-list" className="space-y-2">
          {notices.length === 0 && <li className="text-dim">No warning notices yet.</li>}
          {notices.map((d) => {
            const n = noticeFromContent(d.content);
            return (
              <li key={d.id}>
                <Link href={d.status === 'draft' ? `/inbox/certificates/notice/${d.id}` : `/inbox/documents/${d.id}`} className="block rounded-[12px] bg-white p-4">
                  <span className="flex items-baseline justify-between gap-3"><b className="text-[17px]">{d.number}{n?.classification ? ` · ${n.classification}` : ''}</b><span className="text-sm text-dim">{STATUS[d.status]}</span></span>
                  <span className="block text-dim">{d.propertyAddress || 'Address to add'} · {d.customerName}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
