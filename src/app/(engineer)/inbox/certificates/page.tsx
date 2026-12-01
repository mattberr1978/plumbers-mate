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
import { startAction } from './actions';
import { startNoticeAction } from './notice-actions';
import { bigBtn } from './fields';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gas safety records' };
const STATUS: Record<string, string> = { draft: 'Not finished', sent: 'Sent', paid: 'Sent', void: 'Cancelled' };

export default async function CertificatesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const { error } = await searchParams;
  const db = await getDb();
  const [docs, notices] = await Promise.all([listRecords(db, eng.id), listNotices(db, eng.id)]);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Gas safety records" sub="Landlord (CP12), homeowner and boiler service records" back={{ href: '/inbox/settings', label: 'Hours' }} />
      <div className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
        <form action={startAction.bind(null, null, null, 'landlord')}><button className={`${bigBtn} bg-van text-white`}>Start a new record</button></form>
        <form action={startAction.bind(null, null, null, 'homeowner')}><button className={`${bigBtn} border-2 border-van text-van`}>Start a homeowner record</button></form>
        <form action={startAction.bind(null, null, null, 'service')}><button className={`${bigBtn} border-2 border-van text-van`}>Start a boiler service record</button></form>
        <p className="text-dim">Got the landlord saved? Start from their property on the <Link href="/inbox/customers" className="font-bold underline">Customers</Link> page and it fills in for you.</p>
        <ul data-testid="records-list" className="space-y-2">
          {docs.length === 0 && <li className="text-dim">No records yet.</li>}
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
      <AppTabs eng={eng} active="hours" />
    </main>
  );
}
