import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronRight, FilePlus2, ReceiptText } from 'lucide-react';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { formatMoney } from '@/domain/invoices';
import { listRecords } from '@/server/certificates';
import { listCustomers } from '@/server/customers';
import { listInvoices } from '@/server/invoices';
import { listDueSoon } from '@/server/reminders';
import { getBusinessDetails } from '@/server/business';
import { todayHomeOn } from '@/server/today';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { countNewSurveys, surveysOn } from '@/server/surveys';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { unfinishedRecords } from '@/server/layout-hubs';
import { Group, Row as GRow, StaticRow } from '@/components/ui/grouped';
import { listDocuments } from '@/server/documents';
import { invoiceContent } from '@/server/invoices';
import { DOCUMENT_TYPES, type DocumentType } from '@/domain/documents';
import { paidTick } from '@/domain/friendly';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Paperwork' };

function Row({ href, title, sub, alert }: { href: string; title: string; sub: string; alert?: boolean }) {
  return (
    <Link href={href} className="flex min-h-[64px] items-center justify-between gap-3 border-b border-steel bg-white px-4 py-3 last:border-b-0">
      <span>
        <span className="block text-[17px] font-bold">{title}</span>
        <span className={`block text-[14.5px] ${alert ? 'font-bold text-alarm' : 'text-dim'}`}>{sub}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
    </Link>
  );
}

/** Everything Gary does after the job: certificates, invoices and the people they're for – most-used first. */
export default async function PaperworkPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const { all } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) redirect('/inbox');
  const db = await getDb();
  const certs = isFeatureOn(eng, 'certificates');
  const invoices = isFeatureOn(eng, 'invoices');
  const surveys = surveysOn(eng);
  const [records, money, customers, due, biz, newSurveys] = await Promise.all([
    certs ? listRecords(db, eng.id) : Promise.resolve([]),
    invoices ? listInvoices(db, eng.id, systemClock) : Promise.resolve(null),
    listCustomers(db, eng.id),
    listDueSoon(db, eng, systemClock),
    getBusinessDetails(db, eng.id),
    surveys ? countNewSurveys(db, eng.id) : Promise.resolve(0),
  ]);
  const unfinished = records.filter((r) => r.status === 'draft').length;
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  if (layoutOn(eng)) {
    // AP5: three rows with their state on the right, then the last five things across all of them. Starting and
    // finishing happen inside each list ("To finish" first), so the hub stays short.
    const todo = await unfinishedRecords(db, eng);
    const docs = (await listDocuments(db, eng.id)).filter((d) => d.type !== 'invoice' ? certs : invoices);
    const recent = docs.slice(0, todayHomeOn(eng) ? 4 : 5); // one fewer makes room for the Customers row
    const recordsToFinish = todo.length;
    const invoicesToFinish = money?.drafts.length ?? 0;
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="Paperwork" />
        {!biz && (
          <Link href="/inbox/settings/business/start" className="mx-4 mt-4 block rounded-[12px] bg-white p-4 text-[15px]" data-testid="business-nag">
            <b className="block text-[17px]">Add your business details first</b>
            Your company name, Gas Safe number and bank details go on every record and invoice.
          </Link>
        )}
        {todayHomeOn(eng) && <Group testId="pw-customers"><GRow href="/inbox/customers" title="Customers" value={customers.length ? plural(customers.length, 'person', 'people') : 'Add your first'} /></Group>}
        <Group testId="pw-find" footer={recordsToFinish + invoicesToFinish === 0 ? 'All finished – nothing half-done. Nice.' : undefined}>
          {certs && <GRow href="/inbox/certificates" testId="pw-records" title="Gas safety records" value={recordsToFinish ? <span className="font-semibold text-alarm">{recordsToFinish} to finish</span> : plural(records.length, 'record')} />}
          {invoices && money && <GRow href="/inbox/invoices" testId="pw-invoices" title="Invoices" value={money.overdue.length ? <span className="font-semibold text-alarm">{formatMoney(money.owedPence)} owed</span> : money.owedPence ? `${formatMoney(money.owedPence)} owed` : invoicesToFinish ? `${invoicesToFinish} to finish` : 'Nothing owed'} />}
          <GRow href="/inbox/documents" testId="pw-documents" title="Documents" value={`${docs.length} sent or saved`} />
          {surveys && <GRow href="/inbox/surveys" title="Surveys and works orders" value={newSurveys ? <span className="font-semibold text-alarm">{newSurveys} new</span> : undefined} />}
        </Group>
        <Group title="Recent" testId="needs-finishing">
          {recent.length === 0 && <StaticRow title="Nothing yet" sub="Start a record or an invoice from its list." />}
          {recent.map((d) => {
            const c = d.type === 'invoice' ? invoiceContent(d) : null;
            const value = c ? (d.status === 'paid' ? <span className="font-semibold text-go">{paidTick(c.paidAt)}</span> : formatMoney(c.totalPence)) : d.status === 'draft' ? <span className="font-semibold text-alarm">Not finished</span> : 'Sent';
            return <GRow key={d.id} href={`/inbox/documents/${d.id}`} title={d.customerName} sub={`${DOCUMENT_TYPES[d.type as DocumentType]?.label ?? d.type} · ${d.number}`} value={value} />;
          })}
        </Group>
        <AppTabs eng={eng} active="paperwork" />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Paperwork" sub="Gas safety records, invoices and your customers" />
      <div className="space-y-5 px-[18px] pt-4">
        {(certs || invoices) && (
          <section aria-label="Start something new" className="grid grid-cols-2 gap-2.5">
            {certs && (
              <Link href="/inbox/certificates/new" className="flex min-h-[92px] flex-col justify-between rounded-[14px] bg-van p-3.5 text-white">
                <FilePlus2 aria-hidden className="size-6 text-ochre" />
                <span className="text-[17px] leading-tight font-bold">New gas safety record</span>
              </Link>
            )}
            {invoices && (
              <Link href="/inbox/invoices/new" className="flex min-h-[92px] flex-col justify-between rounded-[14px] bg-van p-3.5 text-white">
                <ReceiptText aria-hidden className="size-6 text-ochre" />
                <span className="text-[17px] leading-tight font-bold">New invoice</span>
              </Link>
            )}
          </section>
        )}

        {!biz && (
          <Link href="/inbox/settings/business/start" className="block rounded-[12px] border-2 border-ochre bg-white p-4 text-[15px]">
            <b className="block text-[17px]">Add your business details first</b>
            Your company name, Gas Safe number and bank details go on every record and invoice.
          </Link>
        )}

        <section>
          <h2 className="mb-1.5 font-cond text-[22px] font-semibold">Your paperwork</h2>
          <div className="overflow-hidden rounded-[12px]">
            {certs && <Row href="/inbox/certificates" title="Gas safety records" sub={unfinished ? `${plural(unfinished, 'record')} not finished yet` : `${plural(records.length, 'record')} – landlord, homeowner and service`} alert={unfinished > 0} />}
            {invoices && money && (
              <Row
                href="/inbox/invoices"
                title="Invoices and money"
                sub={money.overdue.length ? `${plural(money.overdue.length, 'invoice')} overdue · ${formatMoney(money.owedPence)} owed` : money.owedPence ? `${formatMoney(money.owedPence)} owed to you` : 'Nothing owed right now'}
                alert={money.overdue.length > 0}
              />
            )}
            {surveys && <Row href="/inbox/surveys" title="Surveys and works orders" sub={newSurveys ? `${newSurveys} new – check and make the jobs` : 'Add one from an agent or housing association'} alert={newSurveys > 0} />}
            {due.length > 0 && <Row href="/inbox/jobs#due-soon" title="Due soon" sub={`${plural(due.length, 'landlord record')} due in the next 2 months – book them in`} />}
          </div>
        </section>

        <section>
          <h2 className="mb-1.5 font-cond text-[22px] font-semibold">People and places</h2>
          <div className="overflow-hidden rounded-[12px]">
            <Row href="/inbox/customers" title="Customers and landlords" sub={customers.length ? `${plural(customers.length, 'customer')} and their properties` : 'Add the people you work for'} />
            <Row href="/inbox/documents" title="Everything you’ve sent" sub="Records and invoices, with their private links" />
          </div>
        </section>

      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
