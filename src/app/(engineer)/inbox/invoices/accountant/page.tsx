import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { accountantMessage, defaultPeriod, exportFileName, exportPeriods, parsePeriod, summarise } from '@/domain/accountant';
import { formatMoney, longDate } from '@/domain/invoices';
import { systemClock } from '@/domain/time';
import { accountantRows, canExport } from '@/server/accountant';
import { getBusinessDetails } from '@/server/business';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { AccountantShare } from '@/components/inbox/accountant-share';
import { PLACES } from '../../back';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Send to my accountant' };

const chip = (on: boolean) => `inline-flex min-h-11 items-center justify-center rounded-full px-4 text-[15px] font-bold ${on ? 'bg-van text-white' : 'bg-white text-van border border-steel'}`;

/** X1: pick a month or tax year → see the totals → send or download the spreadsheet and summary. */
export default async function AccountantPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const eng = await requireEngineer();
  if (!canExport(eng) || !isFeatureOn(eng, 'paperwork')) notFound();
  const now = systemClock.now();
  const period = parsePeriod((await searchParams).period) ?? defaultPeriod(now);
  const db = await getDb();
  const [rows, biz] = await Promise.all([accountantRows(db, eng, period, systemClock), getBusinessDetails(db, eng.id)]);
  const t = summarise(rows);
  const trading = biz?.tradingName || eng.businessName;
  const msg = accountantMessage({ tradingName: trading, firstName: eng.branding.ownerFirstName, period, totals: t, money: formatMoney });
  const periods = exportPeriods(now);
  const q = `period=${encodeURIComponent(period.key)}`;
  const to = biz?.accountantEmail ?? '';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Send to my accountant" sub="Your invoices for a month or a tax year" back={PLACES.invoices} />
      <div className="space-y-5 px-[18px] pt-4">
        <section aria-labelledby="acc-when" className="space-y-2">
          <h2 id="acc-when" className="font-cond text-[22px] font-semibold">Which dates?</h2>
          <div role="group" aria-label="Tax year" className="grid grid-cols-2 gap-2">
            {periods.slice(0, 2).map((p) => <Link key={p.key} href={`?period=${p.key}`} aria-pressed={p.key === period.key} className={chip(p.key === period.key)}>{p.label}</Link>)}
          </div>
          <div role="group" aria-label="Month" className="grid grid-cols-3 gap-2" data-testid="acc-months">
            {periods.slice(2).map((p) => <Link key={p.key} href={`?period=${p.key}`} aria-pressed={p.key === period.key} className={chip(p.key === period.key)}>{`${p.label.slice(0, 3)} ${p.key.slice(0, 4)}`}</Link>)}
          </div>
        </section>

        <section aria-labelledby="acc-totals" data-testid="acc-totals" className="rounded-[12px] bg-white p-4">
          <h2 id="acc-totals" className="font-cond text-[22px] font-semibold">{period.label}</h2>
          <p className="text-sm text-dim">{longDate(period.from)} to {longDate(period.to)} · {t.count} invoice{t.count === 1 ? '' : 's'}</p>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div><dt className="text-sm text-dim">Invoiced</dt><dd className="text-[19px] font-bold">{formatMoney(t.invoicedPence)}</dd></div>
            <div><dt className="text-sm text-dim">Paid</dt><dd className="text-[19px] font-bold">{formatMoney(t.paidPence)}</dd></div>
            <div><dt className="text-sm text-dim">Unpaid</dt><dd className={`text-[19px] font-bold ${t.unpaidPence ? 'text-alarm' : ''}`}>{formatMoney(t.unpaidPence)}</dd></div>
          </dl>
        </section>

        <div className="space-y-2">
          <AccountantShare period={period.key} csvName={exportFileName(trading, period, 'csv')} pdfName={exportFileName(trading, period, 'pdf')} title={msg.title} text={msg.text} to={to} />
          <p className="text-sm text-dim" data-testid="acc-to">
            {to ? <>Goes to <b>{to}</b>. </> : <>No accountant’s email saved yet. </>}
            <Link href="/inbox/settings/business/getting-paid" className="font-semibold text-van underline">{to ? 'Change it' : 'Add it'} in Business details</Link>
          </p>
          <div className="grid grid-cols-2 gap-2">
            <a href={`/inbox/invoices/accountant/csv?${q}`} download data-testid="acc-csv" className="flex min-h-14 items-center justify-center rounded-[12px] border-2 border-van bg-white text-center font-bold text-van">Spreadsheet (CSV)</a>
            <a href={`/inbox/invoices/accountant/pdf?${q}`} download data-testid="acc-pdf" className="flex min-h-14 items-center justify-center rounded-[12px] border-2 border-van bg-white text-center font-bold text-van">Summary (PDF)</a>
          </div>
          <p className="text-sm text-dim">Sent and paid invoices, by the date on the invoice. Drafts and cancelled invoices are left out.</p>
        </div>
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
