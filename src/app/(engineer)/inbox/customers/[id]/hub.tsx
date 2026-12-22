import Link from 'next/link';
import type { Customer, Document, Engineer, Property } from '@/db/schema';
import { KIND_NAMES, usesCompanyName } from '@/domain/customer';
import { longDate } from '@/domain/gsr';
import { gasCheckBadge } from '@/domain/layout-hubs';
import { nextBooked } from '@/domain/customer-hub';
import { callLink, directionsLink, smsLink } from '@/domain/phone-apps';
import { londonDate, systemClock } from '@/domain/time';
import { PhoneLink } from '@/components/phone-link';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { FoldRow, Group, Row, StaticRow, plainBtn, primaryBtn, secondaryBtn } from '@/components/ui/grouped';
import { billingAddress, propertyAddress } from '@/server/customers';
import type { customerHistory } from '@/server/layout-hubs';
import { customerGlance, shortMoney } from '@/domain/customer-glance';
import { isOverdue } from '@/domain/invoices';
import { invoiceContent } from '@/server/invoices';

const shortDay = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' }).format(d);
const shortIso = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const DOC_NAMES: Record<string, string> = { gas_safety_record: 'Gas safety record', service_record: 'Service record', invoice: 'Invoice' };
const JOB_STATUS: Record<string, string> = { open: 'To call back', snoozed: 'Later', done: 'Done', declined: 'Not for me', booked: 'Booked' };
const docStatus: Record<string, string> = { draft: 'Not finished', sent: 'Sent', paid: 'Paid' };
/** AP4: how many paperwork rows show before "All". */
const PAPERWORK_SHOWN = 3;

/** A document as one row: its name and number, then its state, money and address. Not-finished ones are red. */
export function docRow(d: Document) {
  const href = d.status !== 'draft' || d.type === 'invoice' ? `/inbox/documents/${d.id}` : `/inbox/certificates/${d.id}`;
  const paid = d.type === 'invoice' && d.status === 'paid';
  return (
    <Row key={d.id} href={href} tone={d.status === 'draft' ? 'alarm' : paid ? 'go' : 'normal'} title={`${DOC_NAMES[d.type] ?? 'Document'} ${d.number}`}
      sub={`${paid ? 'Paid ✓' : docStatus[d.status] ?? d.status}${d.type === 'invoice' ? ` · ${shortMoney(invoiceContent(d).totalPence)}` : ''}${d.propertyAddress ? ` · ${d.propertyAddress}` : ''}`} />
  );
}

/**
 * AP4: one customer as a calm page. A header block (name, Call and Text as two equal tinted buttons, address), + New job,
 * then Next job, Homes, Paperwork and Money as groups; notes, jobs and contact details are folded in one row.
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

  const records = history.docs.filter((d) => d.type !== 'invoice');
  const invoices = history.docs.filter((d) => d.type === 'invoice');
  const owed = invoices.filter((d) => d.status === 'sent');
  const owedPence = owed.reduce((s, d) => s + invoiceContent(d).totalPence, 0);
  const overdueOwed = owed.some((d) => isOverdue(invoiceContent(d).dueDate, systemClock.now()));
  const lastPaid = invoices.filter((d) => d.status === 'paid').map((d) => invoiceContent(d).paidAt).filter((x): x is string => !!x).sort().at(-1);
  const hasPaid = invoices.some((d) => d.status === 'paid');
  const dueDates = flags.certs ? props.map((p) => due.get(p.id)) : [];
  const glance = customerGlance({ kind: c.kind, properties: props.length, dueDates, owedPence: flags.invoices ? owedPence : 0, today });
  const next = nextBooked(history.jobs, today);
  const propsWord = c.kind === 'contractor' ? 'Job addresses' : 'Homes';
  const firstRecords = records.slice(0, PAPERWORK_SHOWN);

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-20">
      <AppHeader title={c.name} sub={<span data-testid="customer-glance">{glance.line || KIND_NAMES[c.kind]}</span>} back={{ href: '/inbox/customers', label: 'Customers' }} />
      <section className="mx-4 mt-4 rounded-[12px] bg-white p-4" aria-label="Who">
        {(call || text) && (
          <div className="grid grid-cols-2 gap-3" data-testid="customer-actions">
            {call ? <a href={call} className={secondaryBtn}>Call</a> : <span />}
            {text ? <a href={text} className={secondaryBtn}>Text</a> : <span />}
          </div>
        )}
        {bill && (directions
          ? <a href={directions} target="_blank" rel="noreferrer" className="mt-2 block text-[17px] text-cold-ink underline" data-testid="customer-directions">{bill}</a>
          : <p className="mt-2 text-[17px]">{bill}</p>)}
        <Link href={`/inbox/jobs/new?customer=${c.id}`} className={`${primaryBtn} mt-3`} data-testid="customer-new-job">+ New job</Link>
      </section>

      {next && (
        <Group title="Next job" testId="customer-next-job">
          <Row href={`/inbox/${next.id}`} title={next.label} value={shortIso(next.bookedDate!)} />
        </Group>
      )}

      <Group title={propsWord} testId="properties-list" action={!needsProperty && props.length > 0 ? <Link href={`/inbox/customers/${c.id}/property/new`} className="text-[15px] font-semibold text-cold-ink">+ Add property</Link> : undefined}>
        {needsProperty && <Row href={`/inbox/customers/${c.id}/property/new`} title={c.kind === 'contractor' ? 'Add a job address' : 'Add their first property'} />}
        {props.length === 0 && !needsProperty && <StaticRow title="No properties yet" />}
        {props.map((p) => {
          const nextDue = due.get(p.id);
          const badge = gasCheckBadge([nextDue], today);
          return (
            <Row key={p.id} href={`/inbox/customers/${c.id}/property/${p.id}`} testId="property-card" title={propertyAddress(p)} tone={badge === 'overdue' ? 'alarm' : 'normal'}
              sub={flags.certs ? <span data-testid="next-due">{nextDue ? `${badge === 'overdue' ? 'Next record was due' : 'Next record due'} ${longDate(nextDue)}` : 'No record sent yet'}</span> : p.tenantName ? `Tenant: ${p.tenantName}` : undefined} />
          );
        })}
      </Group>

      {flags.certs && (records.length > 0 || props.length > 0) && (
        <Group title="Paperwork" testId="customer-records">
          {records.length === 0 && <StaticRow title="No records yet" sub="Start one from a home" />}
          {firstRecords.map(docRow)}
          {records.length > PAPERWORK_SHOWN && (
            <FoldRow title="All" count={records.length} testId="fold-records">{records.slice(PAPERWORK_SHOWN).map(docRow)}</FoldRow>
          )}
        </Group>
      )}

      {flags.invoices && (
        <Group title="Money" testId="customer-money">
          <FoldRow title="Owed" count={undefined} value={owedPence > 0 ? <b className={overdueOwed ? 'text-alarm' : 'text-van'}>{shortMoney(owedPence)}{overdueOwed ? ' overdue' : ''}</b> : 'Nothing'} open={glance.open.invoices} testId="fold-invoices"
            sub={lastPaid ? `Last paid ${shortIso(lastPaid.slice(0, 10))}` : hasPaid ? 'Last paid ✓' : 'Nothing paid yet'}>
            <section aria-label="Invoices" data-testid="customer-invoices" className="divide-y divide-steel/70">
              {invoices.map(docRow)}
              <Row href={`/inbox/invoices/new?customer=${c.id}`} title="+ New invoice" />
            </section>
          </FoldRow>
        </Group>
      )}

      <Group>
        <FoldRow title="Notes and history" testId="fold-history">
          <section aria-label="Jobs" data-testid="customer-jobs" className="divide-y divide-steel/70">
            {history.jobs.length === 0 ? <p className="px-4 py-3 text-dim">No jobs yet.</p> : history.jobs.map((j) => (
              <Row key={j.id} href={`/inbox/${j.id}`} title={j.label} sub={`${shortDay(j.createdAt)} · ${JOB_STATUS[j.status] ?? j.status}`} />
            ))}
          </section>
          <div className="space-y-1 border-t border-steel/70 px-4 py-3" data-testid="customer-details">
            {c.phone && <p><span className="text-dim">Mobile </span><PhoneLink phone={c.phone} /></p>}
            {c.email && <p className="truncate"><span className="text-dim">Email </span><a href={`mailto:${c.email}`} className="underline">{c.email}</a></p>}
            {c.kind === 'agent' && c.landlordName && <p><span className="text-dim">For landlord </span>{c.landlordName}</p>}
            <div className="flex gap-4">
              <Link href={`/inbox/customers/${c.id}/edit`} className={plainBtn}>Edit details</Link>
              {flags.phoneApps && <a href={`/inbox/customers/${c.id}/vcard`} className={plainBtn} data-testid="customer-vcard">Save to contacts</a>}
            </div>
          </div>
        </FoldRow>
      </Group>
      <AppTabs eng={eng} active="customers" />
    </main>
  );
}
