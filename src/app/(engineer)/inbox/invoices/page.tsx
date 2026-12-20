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
import { CHIPS, inRange, matchesSearch, parseRange } from '@/domain/date-range';
import { DateFilter } from '@/components/inbox/date-filter';
import { canExport, recentMonths } from '@/server/accountant';

const STATUSES = [{ key: 'unpaid', label: 'Not paid' }, { key: 'overdue', label: 'Overdue' }, { key: 'paid', label: 'Paid' }];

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

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; q?: string; status?: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'invoices') || !isFeatureOn(eng, 'paperwork')) notFound();
  const sp = await searchParams;
  const range = parseRange(sp, systemClock.now());
  const all = await listInvoices(await getDb(), eng.id, systemClock);
  const status = STATUSES.some((s) => s.key === sp.status) ? sp.status : undefined;
  const keep = (docs: Document[], group: string) => docs.filter((d) =>
    (!status || (status === 'unpaid' ? group === 'unpaid' || group === 'overdue' : status === group)) &&
    (!range || inRange(d.createdAt, range)) && matchesSearch([d.customerName, d.propertyAddress, d.number], sp.q ?? ''));
  const m = { ...all, drafts: keep(all.drafts, 'drafts'), unpaid: keep(all.unpaid, 'unpaid'), overdue: keep(all.overdue, 'overdue'), paid: keep(all.paid, 'paid') };
  const active = Boolean(range || sp.q?.trim() || status);
  const count = m.drafts.length + m.unpaid.length + m.overdue.length + m.paid.length;
  const empty = count === 0 && !active;
  // X1: month-by-month totals and the way to the accountant export – only with the switch on.
  const months = canExport(eng) ? await recentMonths(await getDb(), eng, systemClock) : null;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Invoices" sub="What you’re owed" back={PLACES.paperwork} />
      <DateFilter path="/inbox/invoices" chips={CHIPS} state={{ ...sp, status }} search="Customer, address or number" statuses={STATUSES} resultCount={count} active={active} />
      <div className="space-y-5 px-[18px] pt-4">
        <p data-testid="owed" className="rounded-[12px] bg-white p-4"><span className="block text-sm text-dim">You’re owed</span><b className="text-[28px]">{formatMoney(m.owedPence)}</b></p>
        <Link href="/inbox/invoices/new?from=invoices" className="flex min-h-14 w-full items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">New invoice</Link>
        {empty && <Link href="/inbox/invoices/new" className="flex min-h-14 items-center justify-center rounded-[12px] border-2 border-van font-bold text-van" data-testid="empty-action">Make your first invoice</Link>}
        <Group title="Overdue" docs={m.overdue} testId="overdue-list" tone="text-alarm" />
        <Group title="Waiting to be paid" docs={m.unpaid} testId="unpaid-list" />
        <Group title="Not sent yet" docs={m.drafts} testId="drafts-list" />
        <Group title="Paid" docs={m.paid} testId="paid-list" />
        {months && (
          <section aria-labelledby="inv-months" className="space-y-2" data-testid="monthly-totals">
            <h2 id="inv-months" className="font-cond text-[22px] font-semibold">Month by month</h2>
            <details className="rounded-[12px] bg-white">
              <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 font-bold">
                <span>{months[0].label}</span><span>{formatMoney(months[0].invoicedPence)}</span>
              </summary>
              <table className="w-full text-left text-[15px]">
                <thead className="text-sm text-dim"><tr><th className="px-4 py-1 font-semibold">Month</th><th className="py-1 text-right font-semibold">Invoiced</th><th className="px-4 py-1 text-right font-semibold">Unpaid</th></tr></thead>
                <tbody>
                  {months.map((mo) => (
                    <tr key={mo.key} className="border-t border-steel">
                      <td className="px-4 py-2">{mo.label}</td>
                      <td className="py-2 text-right font-bold">{formatMoney(mo.invoicedPence)}</td>
                      <td className={`px-4 py-2 text-right ${mo.unpaidPence ? 'font-bold text-alarm' : 'text-dim'}`}>{formatMoney(mo.unpaidPence)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
            <Link href="/inbox/invoices/accountant" data-testid="to-accountant" className="flex min-h-14 w-full items-center justify-center rounded-[12px] border-2 border-van bg-white text-[17px] font-bold text-van">Send to my accountant</Link>
          </section>
        )}
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
