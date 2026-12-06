import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { formatMoney } from '@/domain/invoices';
import { friendlyDay } from '@/domain/friendly';
import { systemClock } from '@/domain/time';
import { isFeatureOn } from '@/server/features';
import { invoiceContent, listInvoices } from '@/server/invoices';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { PLACES } from '../back';
import type { Document } from '@/db/schema';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Invoices' };

function Group({ title, docs, testId, tone }: { title: string; docs: Document[]; testId: string; tone?: string }) {
  if (docs.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className={`font-cond text-[22px] font-semibold ${tone ?? ''}`}>{title}</h2>
      <ul data-testid={testId} className="space-y-2">
        {docs.map((d) => {
          const c = invoiceContent(d);
          return (
            <li key={d.id}>
              <Link href={`/inbox/documents/${d.id}`} className="block rounded-[12px] bg-white p-4">
                <span className="flex items-baseline justify-between gap-3"><b className="text-[17px]">{d.customerName}</b><b>{formatMoney(c.totalPence)}</b></span>
                <span className="block text-dim">{d.number} · {c.paidAt ? `paid ${friendlyDay(c.paidAt)}` : `due ${friendlyDay(c.dueDate)}`}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default async function InvoicesPage() {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'invoices') || !isFeatureOn(eng, 'paperwork')) notFound();
  const m = await listInvoices(await getDb(), eng.id, systemClock);
  const empty = !m.drafts.length && !m.unpaid.length && !m.overdue.length && !m.paid.length;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Invoices" sub="What you’re owed" back={PLACES.paperwork} />
      <div className="space-y-5 px-[18px] pt-4">
        <p data-testid="owed" className="rounded-[12px] bg-white p-4"><span className="block text-sm text-dim">You’re owed</span><b className="text-[28px]">{formatMoney(m.owedPence)}</b></p>
        <Link href="/inbox/invoices/new?from=invoices" className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">New invoice</Link>
        {empty && <Link href="/inbox/invoices/new" className="flex min-h-14 items-center justify-center rounded-[12px] border-2 border-van font-bold text-van" data-testid="empty-action">Make your first invoice</Link>}
        <Group title="Overdue" docs={m.overdue} testId="overdue-list" tone="text-alarm" />
        <Group title="Waiting to be paid" docs={m.unpaid} testId="unpaid-list" />
        <Group title="Not sent yet" docs={m.drafts} testId="drafts-list" />
        <Group title="Paid" docs={m.paid} testId="paid-list" />
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
