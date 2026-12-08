import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { KIND_NAMES } from '@/domain/customer';
import { PhoneLink } from '@/components/phone-link';
import { longDate } from '@/domain/gsr';
import { nextDueByProperty } from '@/server/certificates';
import { billingAddress, getCustomer, listProperties, propertyAddress } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, layoutOn } from '@/components/inbox/tabs';
import { customerHistory } from '@/server/layout-hubs';
import { CustomerHub } from './hub';
import { directionsLink } from '@/domain/phone-apps';
import { PLACES } from '../../back';
import { bigBtn } from '../fields';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customer' };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = await getCustomer(db, eng.id, id);
  if (!c) notFound();
  const phoneAppsOn = isFeatureOn(eng, 'phoneApps');
  const certsOn = isFeatureOn(eng, 'certificates');
  const [props, due] = await Promise.all([listProperties(db, eng.id, c.id), certsOn ? nextDueByProperty(db, eng.id) : new Map<string, string>()]);
  if (layoutOn(eng)) {
    const history = await customerHistory(db, eng.id, c);
    return <CustomerHub eng={eng} c={c} props={props} due={due} history={history} flags={{ phoneApps: phoneAppsOn, certs: certsOn, invoices: isFeatureOn(eng, 'invoices') }} />;
  }
  const bill = billingAddress(c);
  const needsProperty = props.length === 0 && c.kind !== 'homeowner';
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={c.name} sub={KIND_NAMES[c.kind]} back={PLACES.customers} />
      <div className="space-y-4 px-[18px] pt-4">
        <div className="rounded-[12px] bg-white p-4" data-testid="customer-details">
          {c.phone && <p><span className="block text-sm text-dim">Mobile</span><PhoneLink phone={c.phone} className="text-[19px]" /></p>}
          {c.email && <p className="mt-2"><span className="block text-sm text-dim">Email</span><a href={`mailto:${c.email}`} className="underline">{c.email}</a></p>}
          {c.kind === 'agent' && c.landlordName && <p className="mt-2"><span className="block text-sm text-dim">Acting for landlord</span>{c.landlordName}</p>}
          {bill && <p className="mt-2"><span className="block text-sm text-dim">{c.kind === 'homeowner' ? 'Address' : 'Address for the bill'}</span>{bill}</p>}
          {phoneAppsOn && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {bill && <a href={directionsLink(bill)} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-van font-bold text-van" data-testid="customer-directions">Directions</a>}
              <a href={`/inbox/customers/${c.id}/vcard`} className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-van font-bold text-van" data-testid="customer-vcard">Save to contacts</a>
            </div>
          )}
          <Link href={`/inbox/customers/${c.id}/edit`} className="mt-3 flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel font-bold">Edit details</Link>
        </div>
        {certsOn && <Link href={`/inbox/certificates/new?customer=${c.id}`} className={`${bigBtn} bg-van text-white`}>New gas safety record</Link>}
        {isFeatureOn(eng, 'invoices') && <Link href={`/inbox/invoices/new?customer=${c.id}`} className={`${bigBtn} ${certsOn ? 'border-2 border-van bg-white text-van' : 'bg-van text-white'}`}>New invoice</Link>}
        <h2 className="font-cond text-[22px] font-semibold">{c.kind === 'contractor' ? 'Job addresses' : 'Properties'}</h2>
        {needsProperty && (
          <Link href={`/inbox/customers/${c.id}/property/new`} className={`${bigBtn} border-2 border-van bg-white text-van`}>{c.kind === 'contractor' ? 'Add a job address' : 'Add their first property'}</Link>
        )}
        <ul data-testid="properties-list" className="space-y-2">
          {props.length === 0 && !needsProperty && <li className="text-dim">No properties yet.</li>}
          {props.map((p) => (
            <li key={p.id} className="rounded-[12px] bg-white p-4">
              <b className="text-[17px]">{propertyAddress(p)}</b>
              {p.rented && <span className="block text-dim">Rented</span>}
              {(p.tenantName || p.tenantPhone) && <span className="block">Tenant: {p.tenantName}{p.tenantName && p.tenantPhone ? ' · ' : ''}<PhoneLink phone={p.tenantPhone} /></span>}
              {certsOn && <span className="block text-dim" data-testid="next-due">{due.get(p.id) ? `Next record due ${longDate(due.get(p.id)!)}` : 'No record sent yet'}</span>}
              <div className="mt-2 flex flex-wrap gap-x-4">
                {certsOn && <Link href={`/inbox/certificates/new?customer=${c.id}&property=${p.id}`} className="flex min-h-12 items-center font-bold text-van underline">New record here</Link>}
                <Link href={`/inbox/customers/${c.id}/property/${p.id}`} className="flex min-h-12 items-center font-semibold underline">Edit details</Link>
              </div>
            </li>
          ))}
        </ul>
        {!needsProperty && <Link href={`/inbox/customers/${c.id}/property/new`} className="flex min-h-12 items-center font-bold text-van underline">+ Add property</Link>}
      </div>
      <AppTabs eng={eng} active="customers" />
    </main>
  );
}
