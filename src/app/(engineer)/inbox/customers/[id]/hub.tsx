import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { Customer, Engineer, Property } from '@/db/schema';
import { KIND_NAMES, usesCompanyName } from '@/domain/customer';
import { longDate, type RecordKind } from '@/domain/gsr';
import { gasCheckBadge } from '@/domain/layout-hubs';
import { callLink, directionsLink, smsLink } from '@/domain/phone-apps';
import { londonDate, systemClock } from '@/domain/time';
import { PhoneLink } from '@/components/phone-link';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { billingAddress, propertyAddress } from '@/server/customers';
import type { customerHistory } from '@/server/layout-hubs';
import { startAction } from '../../certificates/actions';
import { customerGlance, shortMoney } from '@/domain/customer-glance';
import { isOverdue } from '@/domain/invoices';
import { invoiceContent } from '@/server/invoices';

const row = 'flex min-h-[60px] items-center justify-between gap-3 border-b border-steel bg-white px-4 py-3 last:border-b-0';
const outline = 'flex min-h-12 flex-1 items-center justify-center rounded-[12px] border-2 border-van bg-white font-bold text-van';
const shortDay = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' }).format(d);
const DOC_NAMES: Record<string, string> = { gas_safety_record: 'Gas safety record', service_record: 'Service record', invoice: 'Invoice' };
const JOB_STATUS: Record<string, string> = { open: 'To call back', snoozed: 'Later', done: 'Done', declined: 'Not for me', booked: 'Booked' };
const docStatus: Record<string, string> = { draft: 'Not finished', sent: 'Sent', paid: 'Paid' };

/** One folded row (the Diary's "Still to sort" pattern): title, one-line sub, count, ›; opens in place. */
function Fold({ title, count, sub, urgent, testId, children, open }: { title: string; count: number; sub: string; urgent?: boolean; testId: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="group border-b border-steel last:border-b-0" data-testid={testId} open={open}>
      <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1"><b className="block text-[17px]">{title}</b><span className="block truncate text-[14.5px] text-dim">{sub}</span></span>
        <span className={`min-w-8 rounded-full px-2 py-0.5 text-center text-[15px] font-bold ${urgent ? 'bg-alarm text-white' : 'bg-enamel text-van'}`}>{count}</span>
        <span aria-hidden className="text-dim transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-steel">{children}</div>
    </details>
  );
}

/**
 * UX5: the top says who they are, Call / Text / Directions and one line ("3 properties · next check due 21 Dec · £120
 * owed"); + New job is the main action; properties, jobs, records and invoices are folded rows, with whatever is due
 * or owed open.
 *
 * N3: one customer as the hub – Call / Text / Directions, then their properties (gas check due, last record, Start gas
 * record in one tap), their jobs and their paperwork. Shown with the appLayout flag on.
 */
export function CustomerHub({ eng, c, props, due, history, flags }: {
  eng: Engineer;
  c: Customer;
  props: Property[];
  due: Map<string, string>;
  history: Awaited<ReturnType<typeof customerHistory>>;
  flags: { phoneApps: boolean; certs: boolean; invoices: boolean };
}) {
  const bill = billingAddress(c);
  const today = londonDate(systemClock.now());
  const hello = `Hi ${usesCompanyName(c.kind) ? 'there' : c.name.trim().split(/\s+/)[0]}, `;
  const call = c.phone ? callLink(c.phone) : null;
  const text = flags.phoneApps && c.phone ? smsLink(c.phone, hello) : null;
  const directions = flags.phoneApps && bill ? directionsLink(bill) : null;
  const needsProperty = props.length === 0 && c.kind !== 'homeowner';
  const recordKind = (p: Property): RecordKind => (p.rented || c.kind === 'landlord' || c.kind === 'agent' ? 'landlord' : 'homeowner');

  const records = history.docs.filter((d) => d.type !== 'invoice');
  const invoices = history.docs.filter((d) => d.type === 'invoice');
  const owed = invoices.filter((d) => d.status === 'sent');
  const owedPence = owed.reduce((s, d) => s + invoiceContent(d).totalPence, 0);
  const overdueOwed = owed.some((d) => isOverdue(invoiceContent(d).dueDate, systemClock.now()));
  const dueDates = flags.certs ? props.map((p) => due.get(p.id)) : [];
  const glance = customerGlance({ kind: c.kind, properties: props.length, dueDates, owedPence: flags.invoices ? owedPence : 0, today });
  const propBadge = gasCheckBadge(dueDates, today);
  const lastRecordDate = records.find((d) => d.status !== 'draft');
  const docLink = (d: (typeof history.docs)[number]) => (d.status !== 'draft' || d.type === 'invoice' ? `/inbox/documents/${d.id}` : `/inbox/certificates/${d.id}`);
  const docRow = (d: (typeof history.docs)[number]) => (
    <Link key={d.id} href={docLink(d)} className={row}>
      <span><span className="block text-[17px] font-bold">{DOC_NAMES[d.type] ?? 'Document'} {d.number}</span><span className={`block text-[14.5px] ${d.status === 'draft' ? 'font-bold text-alarm' : 'text-dim'}`}>{docStatus[d.status] ?? d.status}{d.type === 'invoice' ? ` · ${shortMoney(invoiceContent(d).totalPence)}` : ''}{d.propertyAddress ? ` · ${d.propertyAddress}` : ''}</span></span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
    </Link>
  );
  const propsWord = c.kind === 'contractor' ? 'Job addresses' : 'Properties';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={c.name} sub={KIND_NAMES[c.kind]} back={{ href: '/inbox/customers', label: 'Customers' }} />
      <div className="space-y-4 px-[18px] pt-4">
        {(call || text || directions) && (
          <div className="flex gap-2" data-testid="customer-actions">
            {call && <a href={call} className={outline}>Call</a>}
            {text && <a href={text} className={outline}>Text</a>}
            {directions && <a href={directions} target="_blank" rel="noreferrer" className={outline} data-testid="customer-directions">Directions</a>}
          </div>
        )}
        {glance.line && <p className="text-[17px] font-semibold" data-testid="customer-glance">{glance.line}</p>}

        <Link href={`/inbox/jobs/new?customer=${c.id}`} className="flex min-h-14 items-center justify-center rounded-[12px] bg-van text-[19px] font-bold text-white" data-testid="customer-new-job">+ New job</Link>

        <div className="overflow-hidden rounded-[14px] border-2 border-steel bg-white">
          <Fold title={propsWord} count={props.length} urgent={propBadge === 'overdue'} open={glance.open.properties} testId="fold-properties"
            sub={glance.open.properties && props.length === 0 ? 'Add one to start a gas record' : propBadge ? `${propBadge === 'overdue' ? 'Gas check overdue' : 'Gas check due soon'}` : 'Addresses, tenants and gas checks'}>
            <section aria-label={propsWord} data-testid="properties-list" className="space-y-2 p-3">
              {needsProperty && <Link href={`/inbox/customers/${c.id}/property/new`} className="flex min-h-14 items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">{c.kind === 'contractor' ? 'Add a job address' : 'Add their first property'}</Link>}
              {props.length === 0 && !needsProperty && <p className="px-1 text-dim">No properties yet.</p>}
              <ul className="space-y-2">
                {props.map((p) => {
                  const next = due.get(p.id);
                  const badge = gasCheckBadge([next], today);
                  const last = history.lastRecord.get(p.id);
                  return (
                    <li key={p.id} className="rounded-[12px] border-2 border-steel bg-white p-3" data-testid="property-card">
                      <b className="text-[17px]">{propertyAddress(p)}</b>
                      {(p.tenantName || p.tenantPhone) && <span className="block">Tenant: {p.tenantName}{p.tenantName && p.tenantPhone ? ' · ' : ''}<PhoneLink phone={p.tenantPhone} /></span>}
                      {flags.certs && (
                        <>
                          <span className={`block ${badge === 'overdue' ? 'font-bold text-alarm' : badge === 'due' ? 'font-bold text-ochre-ink' : 'text-dim'}`} data-testid="next-due">
                            {next ? `${badge === 'overdue' ? 'Next record was due' : 'Next record due'} ${longDate(next)}` : 'No record sent yet'}
                          </span>
                          {last && <span className="block text-sm text-dim">Last record {longDate(last)}</span>}
                        </>
                      )}
                      <div className="mt-2 flex items-center gap-3">
                        {flags.certs && (
                          <form action={startAction.bind(null, c.id, p.id, recordKind(p))} className="flex-1">
                            <button className="min-h-12 w-full rounded-[12px] bg-van px-3 font-bold text-white" data-testid="start-gas-record">Start gas record</button>
                          </form>
                        )}
                        <Link href={`/inbox/customers/${c.id}/property/${p.id}`} className="flex min-h-12 items-center px-1 font-semibold underline">Edit details</Link>
                      </div>
                      {flags.certs && <Link href={`/inbox/certificates/new?customer=${c.id}&property=${p.id}`} className="flex min-h-11 items-center text-[15px] font-semibold text-van underline">Other record, e.g. boiler service</Link>}
                    </li>
                  );
                })}
              </ul>
              {!needsProperty && <Link href={`/inbox/customers/${c.id}/property/new`} className="flex min-h-12 items-center px-1 font-bold text-van underline">+ Add property</Link>}
            </section>
          </Fold>

          <Fold title="Jobs" count={history.jobs.length} testId="fold-jobs" sub={history.jobs[0] ? `Latest: ${history.jobs[0].label}, ${shortDay(history.jobs[0].createdAt)}` : 'No jobs yet'}>
            <section aria-label="Jobs" data-testid="customer-jobs">
              {history.jobs.length === 0 ? <p className="px-4 py-3 text-dim">No jobs yet.</p> : history.jobs.map((j) => (
                <Link key={j.id} href={`/inbox/${j.id}`} className={row}>
                  <span><span className="block text-[17px] font-bold">{j.label}</span><span className="block text-[14.5px] text-dim">{shortDay(j.createdAt)} · {JOB_STATUS[j.status] ?? j.status}</span></span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
                </Link>
              ))}
            </section>
          </Fold>

          {flags.certs && (
            <Fold title="Gas safety records" count={records.length} testId="fold-records"
              sub={records.some((d) => d.status === 'draft') ? 'One not finished yet' : lastRecordDate ? `Last one ${shortDay(lastRecordDate.createdAt)}` : 'None yet'}>
              <section aria-label="Gas safety records" data-testid="customer-records">
                {records.length === 0 ? <p className="px-4 py-3 text-dim">Nothing yet – start one from a property.</p> : records.map(docRow)}
              </section>
            </Fold>
          )}

          {flags.invoices && (
            <Fold title="Invoices" count={invoices.length} urgent={overdueOwed} open={glance.open.invoices} testId="fold-invoices"
              sub={owedPence > 0 ? `${shortMoney(owedPence)} owed${overdueOwed ? ', overdue' : ''}` : invoices.length ? 'Nothing owed' : 'None yet'}>
              <section aria-label="Invoices" data-testid="customer-invoices">
                {invoices.map(docRow)}
                <Link href={`/inbox/invoices/new?customer=${c.id}`} className="flex min-h-12 items-center px-4 font-bold text-van underline">+ New invoice</Link>
              </section>
            </Fold>
          )}
        </div>

        <div className="rounded-[12px] bg-white p-4" data-testid="customer-details">
          {c.phone && <p><span className="text-dim">Mobile </span><PhoneLink phone={c.phone} /></p>}
          {c.email && <p className="truncate"><span className="text-dim">Email </span><a href={`mailto:${c.email}`} className="underline">{c.email}</a></p>}
          {c.kind === 'agent' && c.landlordName && <p><span className="text-dim">For landlord </span>{c.landlordName}</p>}
          {bill && <p><span className="text-dim">{c.kind === 'homeowner' ? 'Address ' : 'Bill to '}</span>{bill}</p>}
          <div className="mt-1 flex gap-4">
            <Link href={`/inbox/customers/${c.id}/edit`} className="flex min-h-11 items-center font-bold text-van underline">Edit details</Link>
            {flags.phoneApps && <a href={`/inbox/customers/${c.id}/vcard`} className="flex min-h-11 items-center font-bold text-van underline" data-testid="customer-vcard">Save to contacts</a>}
          </div>
        </div>
      </div>
      <AppTabs eng={eng} active="customers" />
    </main>
  );
}
