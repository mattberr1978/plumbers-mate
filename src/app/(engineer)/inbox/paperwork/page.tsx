import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronRight, ClipboardList, FilePlus2, ReceiptText, TriangleAlert } from 'lucide-react';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { formatMoney } from '@/domain/invoices';
import { listRecords } from '@/server/certificates';
import { listCustomers } from '@/server/customers';
import { listInvoices } from '@/server/invoices';
import { listDueSoon } from '@/server/reminders';
import { getBusinessDetails } from '@/server/business';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { countNewSurveys, surveysOn } from '@/server/surveys';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { unfinishedRecords } from '@/server/layout-hubs';
import { startNoticeAction } from '../certificates/notice-actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Paperwork' };

/** N3: unfinished things shown before "Show all". */
const FIRST = 5;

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
    // N3: Start → Needs finishing → Money → Due soon → Find. Customers have their own tab; no Tools. The words on each tile
    // and row are the title of the page it opens (N1), so the Start tiles say "New …" and invoices sit under Money.
    const todo = await unfinishedRecords(db, eng);
    const draftInvoices = money?.drafts ?? [];
    const finishing = [
      ...todo.map((u) => <Row key={u.id} href={u.href} title={`${u.who} · ${u.number}`} sub={`${u.what} – ${u.missing}`} alert />),
      ...draftInvoices.map((d) => <Row key={d.id} href={`/inbox/documents/${d.id}`} title={`${d.customerName} · ${d.number}`} sub="Invoice – check it and send it" alert />),
    ];
    const tile = 'flex min-h-[84px] w-full flex-col justify-between rounded-[14px] bg-van p-3.5 text-left text-white';
    const h2 = 'mb-1.5 font-cond text-[15px] font-bold tracking-[0.08em] text-dim uppercase';
    return (
      <main className="mx-auto min-h-dvh max-w-lg pb-28">
        <AppHeader title="Paperwork" sub="Start it, finish it, find it" />
        <div className="space-y-5 px-[18px] pt-4">
          {!biz && (
            <Link href="/inbox/settings/business" className="block rounded-[12px] border-2 border-ochre bg-white p-4 text-[15px]" data-testid="business-nag">
              <b className="block text-[17px]">Add your business details first</b>
              Your company name, Gas Safe number and bank details go on every record and invoice.
            </Link>
          )}

          {(certs || invoices || surveys) && (
            <section aria-labelledby="pw-start" data-testid="pw-start">
              <h2 id="pw-start" className={h2}>Start</h2>
              <div className="grid grid-cols-2 gap-2.5">
                {certs && <Link href="/inbox/certificates/new" className={tile}><FilePlus2 aria-hidden className="size-6 text-ochre" /><span className="text-[17px] leading-tight font-bold">New gas safety record</span></Link>}
                {invoices && <Link href="/inbox/invoices/new" className={tile}><ReceiptText aria-hidden className="size-6 text-ochre" /><span className="text-[17px] leading-tight font-bold">New invoice</span></Link>}
                {certs && <form action={startNoticeAction.bind(null, null, null)}><button className={tile}><TriangleAlert aria-hidden className="size-6 text-ochre" /><span className="text-[17px] leading-tight font-bold">Warning notice</span></button></form>}
                {surveys && <Link href="/inbox/surveys" className={tile}><ClipboardList aria-hidden className="size-6 text-ochre" /><span className="text-[17px] leading-tight font-bold">Surveys and works orders{newSurveys ? ` · ${newSurveys} new` : ''}</span></Link>}
              </div>
            </section>
          )}

          <section aria-labelledby="pw-finish" data-testid="needs-finishing">
            <h2 id="pw-finish" className={h2}>Needs finishing{todo.length + draftInvoices.length ? ` · ${todo.length + draftInvoices.length}` : ''}</h2>
            {todo.length + draftInvoices.length === 0 ? (
              <p className="rounded-[12px] bg-white p-4 text-[15.5px] text-van-2" data-testid="all-finished">All finished – nothing half-done. Nice.</p>
            ) : (
              <>
                <div className="overflow-hidden rounded-[12px]" data-long-list>
                  {finishing.slice(0, all === '1' ? undefined : FIRST)}
                </div>
                {all !== '1' && finishing.length > FIRST && <Link href="/inbox/paperwork?all=1" data-testid="finishing-show-all" className="mt-2 flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel bg-white font-bold">Show all ({finishing.length})</Link>}
              </>
            )}
          </section>

          {invoices && money && (
            <section aria-labelledby="pw-money">
              <h2 id="pw-money" className={h2}>Money</h2>
              <div className="overflow-hidden rounded-[12px]">
                <Row
                  href="/inbox/invoices"
                  title="Invoices and money"
                  sub={[money.owedPence ? `${formatMoney(money.owedPence)} owed to you` : 'Nothing owed right now', money.overdue.length ? `${plural(money.overdue.length, 'invoice')} overdue – chase them` : ''].filter(Boolean).join(' · ')}
                  alert={money.overdue.length > 0}
                />
              </div>
            </section>
          )}

          {due.length > 0 && (
            <section aria-label="Due soon">
              <div className="overflow-hidden rounded-[12px]">
                <Row href="/inbox/jobs#due-soon" title="Due soon" sub={`${plural(due.length, 'landlord record')} due in the next 2 months – book them in`} />
              </div>
            </section>
          )}

          <section aria-labelledby="pw-find" data-testid="pw-find">
            <h2 id="pw-find" className={h2}>Find</h2>
            <div className="overflow-hidden rounded-[12px]">
              {certs && <Row href="/inbox/certificates" title="Gas safety records" sub={plural(records.length, 'record') + ' – landlord, homeowner and service'} />}
              <Row href="/inbox/documents" title="Everything you’ve sent" sub="Records and invoices, with their private links" />
            </div>
          </section>
        </div>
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
          <Link href="/inbox/settings/business" className="block rounded-[12px] border-2 border-ochre bg-white p-4 text-[15px]">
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
