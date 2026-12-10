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

const row = 'flex min-h-[60px] items-center justify-between gap-3 border-b border-steel bg-white px-4 py-3 last:border-b-0';
const outline = 'flex min-h-12 flex-1 items-center justify-center rounded-[12px] border-2 border-van bg-white font-bold text-van';
const h2 = 'mb-1.5 font-cond text-[15px] font-bold tracking-[0.08em] text-dim uppercase';
const DOC_NAMES: Record<string, string> = { gas_safety_record: 'Gas safety record', service_record: 'Service record', invoice: 'Invoice' };
const JOB_STATUS: Record<string, string> = { open: 'To call back', snoozed: 'Later', done: 'Done', declined: 'Not for me', booked: 'Booked' };
const docStatus: Record<string, string> = { draft: 'Not finished', sent: 'Sent', paid: 'Paid' };

/**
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

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={c.name} sub={KIND_NAMES[c.kind]} back={{ href: '/inbox/customers', label: 'Customers' }} />
      <div className="space-y-5 px-[18px] pt-4">
        {(call || text || directions) && (
          <div className="flex gap-2" data-testid="customer-actions">
            {call && <a href={call} className="flex min-h-14 flex-1 items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">Call</a>}
            {text && <a href={text} className={outline}>Text</a>}
            {directions && <a href={directions} target="_blank" rel="noreferrer" className={outline} data-testid="customer-directions">Directions</a>}
          </div>
        )}

        <div className="rounded-[12px] bg-white p-4" data-testid="customer-details">
          {c.phone && <p><span className="block text-sm text-dim">Mobile</span><PhoneLink phone={c.phone} className="text-[19px]" /></p>}
          {c.email && <p className="mt-2"><span className="block text-sm text-dim">Email</span><a href={`mailto:${c.email}`} className="underline">{c.email}</a></p>}
          {c.kind === 'agent' && c.landlordName && <p className="mt-2"><span className="block text-sm text-dim">Acting for landlord</span>{c.landlordName}</p>}
          {bill && <p className="mt-2"><span className="block text-sm text-dim">{c.kind === 'homeowner' ? 'Address' : 'Address for the bill'}</span>{bill}</p>}
          <Link href={`/inbox/customers/${c.id}/edit`} className="mt-3 flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel font-bold">Edit details</Link>
        </div>

        <section aria-labelledby="hub-properties" data-testid="properties-list">
          <h2 id="hub-properties" className={h2}>{c.kind === 'contractor' ? 'Job addresses' : 'Properties'} · {props.length}</h2>
          {needsProperty && <Link href={`/inbox/customers/${c.id}/property/new`} className="flex min-h-14 items-center justify-center rounded-[12px] bg-van text-[17px] font-bold text-white">{c.kind === 'contractor' ? 'Add a job address' : 'Add their first property'}</Link>}
          {props.length === 0 && !needsProperty && <p className="text-dim">No properties yet.</p>}
          <ul className="space-y-2">
            {props.map((p) => {
              const next = due.get(p.id);
              const badge = gasCheckBadge([next], today);
              const last = history.lastRecord.get(p.id);
              return (
                <li key={p.id} className="rounded-[12px] bg-white p-4" data-testid="property-card">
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
          {!needsProperty && <Link href={`/inbox/customers/${c.id}/property/new`} className="flex min-h-12 items-center font-bold text-van underline">+ Add property</Link>}
        </section>

        <section aria-labelledby="hub-jobs" data-testid="customer-jobs">
          <h2 id="hub-jobs" className={h2}>Jobs · {history.jobs.length}</h2>
          {history.jobs.length === 0 ? <p className="text-dim">No jobs yet.</p> : (
            <div className="overflow-hidden rounded-[12px]">
              {history.jobs.map((j) => (
                <Link key={j.id} href={`/inbox/${j.id}`} className={row}>
                  <span><span className="block text-[17px] font-bold">{j.label}</span><span className="block text-[14.5px] text-dim">{new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' }).format(j.createdAt)} · {JOB_STATUS[j.status] ?? j.status}</span></span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
                </Link>
              ))}
            </div>
          )}
        </section>

        {(flags.certs || flags.invoices) && (
          <section aria-labelledby="hub-paperwork" data-testid="customer-paperwork">
            <h2 id="hub-paperwork" className={h2}>Paperwork · {history.docs.length}</h2>
            {history.docs.length === 0 ? <p className="text-dim">Nothing yet.</p> : (
              <div className="overflow-hidden rounded-[12px]">
                {history.docs.map((d) => (
                  <Link key={d.id} href={d.status !== 'draft' ? `/inbox/documents/${d.id}` : d.type === 'invoice' ? `/inbox/documents/${d.id}` : `/inbox/certificates/${d.id}`} className={row}>
                    <span><span className="block text-[17px] font-bold">{DOC_NAMES[d.type] ?? 'Document'} {d.number}</span><span className={`block text-[14.5px] ${d.status === 'draft' ? 'font-bold text-alarm' : 'text-dim'}`}>{docStatus[d.status] ?? d.status}{d.propertyAddress ? ` · ${d.propertyAddress}` : ''}</span></span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
                  </Link>
                ))}
              </div>
            )}
            {flags.invoices && <Link href={`/inbox/invoices/new?customer=${c.id}`} className="mt-2 flex min-h-12 items-center font-bold text-van underline">+ New invoice</Link>}
          </section>
        )}

        {flags.phoneApps && <a href={`/inbox/customers/${c.id}/vcard`} className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-van font-bold text-van" data-testid="customer-vcard">Save to contacts</a>}
      </div>
      <AppTabs eng={eng} active="customers" />
    </main>
  );
}
