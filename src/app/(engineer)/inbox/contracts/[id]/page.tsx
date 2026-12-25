import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { dayLabel } from '@/domain/booking';
import { money, weekStart } from '@/domain/contract-pay';
import { longDate } from '@/domain/gsr';
import { londonDate, systemClock } from '@/domain/time';
import { cisMonths, contractsOn, getContract, payWeeks } from '@/server/contracts';
import { listsByWeek } from '@/server/tally';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { ContractForm } from '../form';
import { recordPaymentAction, removePaymentAction } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Contract' };

const box = 'mt-1 block min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-[18px]';

/**
 * CW: one contract – each week's visits, gross, CIS and what should arrive; log what did arrive and see a short
 * payment straight away. CIS by tax month, to check the contractor's monthly statement. Rates and CIS below.
 */
export default async function ContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string; paid?: string; rates?: string }> }) {
  const { id } = await params;
  const { error, saved, paid, rates } = await searchParams;
  const eng = await requireEngineer();
  if (!contractsOn(eng)) notFound();
  const db = await getDb();
  const c = await getContract(db, eng, id);
  if (!c) notFound();
  const weeks = await payWeeks(db, eng, c);
  const lists = await listsByWeek(db, eng, c.id);
  const months = cisMonths(weeks, c.cisRate);
  const today = londonDate(systemClock.now());
  const lastWeek = weekStart(new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10));
  const owed = weeks.filter((w) => !w.payments.length && w.weekStart < weekStart(today)).reduce((s, w) => s + w.net, 0);

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={c.name} sub={c.cisRate ? `CIS ${c.cisRate}% taken off` : 'Paid gross – no CIS'} back={{ href: '/inbox/contracts', label: 'Contract work' }} />
      {error && <p role="alert" className="mx-[18px] mt-4 rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}
      {saved && <p role="status" className="mx-[18px] mt-4 font-semibold text-van">Saved ✓</p>}
      {paid && <p role="status" className="mx-[18px] mt-4 font-semibold text-van">Payment logged ✓</p>}

      {owed > 0 && (
        <p className="mx-[18px] mt-4 rounded-[12px] bg-van p-4 text-white" data-testid="owed">
          <span className="block text-[15px] opacity-80">Still to come for finished weeks</span>
          <b className="font-cond text-[32px]">{money(owed)}</b>
        </p>
      )}

      <section id="weeks" aria-labelledby="weeks-h" className="pt-4">
        <h2 id="weeks-h" className="px-[18px] pb-2 font-cond text-[22px] font-semibold">Week by week</h2>
        {weeks.length === 0 ? (
          <p className="px-[18px] text-dim">Nothing yet. Add a list for {c.name} on a day (Diary → a day → + Add a list of addresses) and each finished stop is priced here.</p>
        ) : (
          <ul className="space-y-2 px-[18px]" data-testid="pay-weeks">
            {weeks.map((w) => (
              <li key={w.weekStart} className={`rounded-[12px] border-2 bg-white p-3 ${w.short ? 'border-alarm' : 'border-transparent'}`} data-testid="pay-week">
                <p className="flex items-baseline justify-between gap-2">
                  <b className="font-cond text-[20px]">Week of {dayLabel(w.weekStart)}</b>
                  <span className="text-[15px] text-dim">{w.done} done{w.noAccess ? ` · ${w.noAccess} no access` : ''}</span>
                </p>
                <p className="text-[15px] text-van-2">{money(w.gross)} gross{c.cisRate ? ` − ${money(w.cis)} CIS` : ''} = <b>{money(w.net)} to come</b></p>
                {lists.has(w.weekStart) && (
                  <p className="flex flex-wrap gap-x-4 text-[15px]" data-testid="week-days">
                    {lists.get(w.weekStart)!.map((d) => <Link key={d.id} href={`/inbox/route/${d.id}/tally`} className="inline-flex min-h-11 items-center font-semibold text-cold-ink" aria-label={`Tally for ${dayLabel(d.day)}`}>{dayLabel(d.day)} ›</Link>)}
                  </p>
                )}
                {w.payments.map((p) => (
                  <form key={p.id} action={removePaymentAction.bind(null, c.id, p.id)} className="mt-1 flex items-center justify-between gap-2 text-[15px]">
                    <span>Received {money(p.amount)} on {longDate(p.receivedOn)}{p.note ? ` · ${p.note}` : ''}</span>
                    <button className="min-h-10 px-2 text-[14px] text-dim underline" aria-label={`Remove the ${money(p.amount)} payment`}>Remove</button>
                  </form>
                ))}
                {w.gap !== null && (
                  <p className={`mt-1 font-bold ${w.short ? 'text-alarm' : 'text-go'}`} data-testid="pay-check">
                    {w.short ? `Short by ${money(-w.gap)} – worth a query` : w.gap > 100 ? `${money(w.gap)} more than expected` : 'Paid right ✓'}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <details id="pay" className="group mx-[18px] mt-5 rounded-[12px] bg-white" open={Boolean(error)}>
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden" data-testid="pay-open">
          <span className="flex-1"><b className="block text-[17px]">Log a payment</b><span className="text-[14.5px] text-dim">Money in from {c.name} – checked against what should come</span></span>
          <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
        </summary>
        <form action={recordPaymentAction.bind(null, c.id)} className="space-y-3 border-t border-steel p-4" data-testid="pay-form">
          <label className="block font-semibold">For the week of
            <select name="week" defaultValue={weeks.find((w) => !w.payments.length && w.weekStart < weekStart(today))?.weekStart ?? lastWeek} className={box}>
              {[...new Set([...weeks.map((w) => w.weekStart), lastWeek, weekStart(today)])].sort().reverse().map((ws) => <option key={ws} value={ws}>{dayLabel(ws)}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-semibold">Amount (£)<input name="amount" inputMode="decimal" required placeholder="812.40" className={box} /></label>
            <label className="block font-semibold">Arrived on<input name="received" type="date" defaultValue={today} required className={box} /></label>
          </div>
          <label className="block font-semibold">Note <span className="font-normal text-dim">(optional)</span><input name="note" placeholder="e.g. remittance 1042" className={box} /></label>
          <button className="min-h-14 w-full rounded-[12px] bg-van font-cond text-[20px] font-bold text-white">Log it</button>
        </form>
      </details>

      {c.cisRate > 0 && months.length > 0 && (
        <section aria-labelledby="cis-h" className="px-[18px] pt-5" data-testid="cis-months">
          <h2 id="cis-h" className="pb-1 font-cond text-[22px] font-semibold">CIS by tax month</h2>
          <p className="pb-2 text-[15px] text-dim">Check these against {c.name}’s monthly statements – your accountant needs them.</p>
          <table className="w-full overflow-hidden rounded-[12px] bg-white text-[15px]">
            <thead><tr className="text-left text-dim"><th className="p-2 font-semibold">Month to</th><th className="p-2 font-semibold">Paid you</th><th className="p-2 font-semibold">CIS taken</th></tr></thead>
            <tbody>{months.map((m) => <tr key={m.to} className="border-t border-steel"><td className="p-2">{longDate(m.to)}</td><td className="p-2">{money(m.paid)}</td><td className="p-2 font-bold">{money(m.cis)}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <details className="group mx-[18px] mt-3 rounded-[12px] bg-white" open={Boolean(saved || rates)} id="rates">
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden" data-testid="rates-open">
          <span className="flex-1"><b className="block text-[17px]">Rates and CIS</b><span className="text-[14.5px] text-dim">{c.cisRate ? `CIS ${c.cisRate}%` : 'Gross'} · gas safety check £{(c.rates.lgsr / 100).toFixed(2)} · repair £{(c.rates.repair / 100).toFixed(2)}</span></span>
          <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
        </summary>
        <div className="border-t border-steel"><ContractForm c={c} /></div>
      </details>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
