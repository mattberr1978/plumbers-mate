import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { formatMoney } from '@/domain/invoices';
import { Group, Row, FoldRow, primaryBtn, secondaryBtn, plainBtn } from '@/components/ui/grouped';
import { friendlyDay, paidTick } from '@/domain/friendly';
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

const SHOWN = 10;

function InvoiceGroup({ title, docs, testId, tone, all, allHref }: { title: string; docs: Document[]; testId: string; tone?: 'alarm'; all?: boolean; allHref?: string }) {
  if (docs.length === 0) return null;
  const shown = all ? docs : docs.slice(0, SHOWN);
  return (
    <Group title={title} testId={testId} footer={shown.length < docs.length && allHref ? <Link href={allHref} className={plainBtn}>Show all {docs.length}</Link> : undefined}>
      {shown.map((d) => {
        const c = invoiceContent(d);
        return (
          <Row key={d.id} href={`/inbox/documents/${d.id}`} title={d.customerName} tone={tone}
            sub={`${d.number} · ${c.paidAt ? `paid ${friendlyDay(c.paidAt)}` : d.status === 'draft' ? 'not sent yet' : `due ${friendlyDay(c.dueDate)}`}`}
            value={d.status === 'paid' ? <span className="font-semibold text-go">{paidTick(c.paidAt)}</span> : <b className="text-[17px] text-van">{formatMoney(c.totalPence)}</b>} />
        );
      })}
    </Group>
  );
}

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; q?: string; status?: string; all?: string }> }) {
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
  const showAll = active || sp.all === '1';
  // X1: month-by-month totals and the way to the accountant export – only with the switch on.
  const months = canExport(eng) ? await recentMonths(await getDb(), eng, systemClock) : null;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Invoices" back={PLACES.paperwork} />
      <DateFilter path="/inbox/invoices" chips={CHIPS} state={{ ...sp, status }} search="Customer, address or number" compact statuses={STATUSES} resultCount={count} active={active} />
      <p data-testid="owed" className="mx-4 mt-4 px-4"><span className="block text-[13px] font-semibold tracking-[0.04em] text-dim uppercase">You’re owed</span><b className="font-cond text-[40px] leading-none">{formatMoney(m.owedPence)}</b></p>
      <div className="mx-4 mt-4"><Link href="/inbox/invoices/new?from=invoices" className={primaryBtn}>New invoice</Link></div>
      {empty && <div className="mx-4 mt-3"><Link href="/inbox/invoices/new" className={secondaryBtn} data-testid="empty-action">Make your first invoice</Link></div>}
      <InvoiceGroup title="To finish" docs={m.drafts} testId="drafts-list" all={showAll} allHref="/inbox/invoices?all=1" />
      <InvoiceGroup title="Overdue" docs={m.overdue} testId="overdue-list" tone="alarm" all={showAll} allHref="/inbox/invoices?all=1" />
      <InvoiceGroup title="Waiting to be paid" docs={m.unpaid} testId="unpaid-list" all={showAll} allHref="/inbox/invoices?all=1" />
      <InvoiceGroup title="Paid" docs={m.paid} testId="paid-list" all={showAll} allHref="/inbox/invoices?all=1" />
      {months && (
        <Group title="Month by month" testId="monthly-totals">
          <FoldRow title={months[0].label} value={formatMoney(months[0].invoicedPence)}>
            <table className="w-full text-left text-[15px]">
              <thead className="text-[13px] text-dim"><tr><th className="px-4 py-1 font-semibold">Month</th><th className="py-1 text-right font-semibold">Invoiced</th><th className="px-4 py-1 text-right font-semibold">Unpaid</th></tr></thead>
              <tbody>
                {months.map((mo) => (
                  <tr key={mo.key} className="border-t border-steel/70">
                    <td className="px-4 py-2">{mo.label}</td>
                    <td className="py-2 text-right font-bold">{formatMoney(mo.invoicedPence)}</td>
                    <td className={`px-4 py-2 text-right ${mo.unpaidPence ? 'font-bold text-alarm' : 'text-dim'}`}>{formatMoney(mo.unpaidPence)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </FoldRow>
          <Row href="/inbox/invoices/accountant" testId="to-accountant" title="Send to my accountant" />
        </Group>
      )}
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
