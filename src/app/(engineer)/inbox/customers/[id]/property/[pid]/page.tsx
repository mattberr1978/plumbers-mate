import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { longDate, gsrFromContent, type RecordKind } from '@/domain/gsr';
import { gasCheckBadge } from '@/domain/layout-hubs';
import { londonDate, systemClock } from '@/domain/time';
import { nextDueByProperty, recordLinks } from '@/server/certificates';
import { getCustomer, getProperty, propertyAddress } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { customerHistory } from '@/server/layout-hubs';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { PhoneLink } from '@/components/phone-link';
import { GasRateCalc } from '@/components/gas-rate-calc';
import { FoldRow, Group, Row, StaticRow, primaryBtn } from '@/components/ui/grouped';
import { startAction } from '../../../../certificates/actions';
import { docRow } from '../../hub';
import { PropertyForm } from './property-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Property' };

/** AP4: certificates shown before the rest are left to the customer's page. */
const CERTS_SHOWN = 5;

/** Add a property (pid "new"), or one home: its next check, appliances, certificates and the gas rate tool. */
export default async function PropertyPage({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ then?: string; error?: string }> }) {
  const [{ id, pid }, { then, error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const c = await getCustomer(db, eng.id, id);
  if (!c) notFound();
  if (pid === 'new') return <PropertyForm eng={eng} c={c} p={null} then={then} error={error} />;
  const p = await getProperty(db, eng.id, c.id, pid);
  if (!p) notFound();

  const certs = isFeatureOn(eng, 'certificates');
  const today = londonDate(systemClock.now());
  const [due, history] = await Promise.all([certs ? nextDueByProperty(db, eng.id) : new Map<string, string>(), customerHistory(db, eng.id, c)]);
  const next = due.get(p.id);
  const badge = gasCheckBadge([next], today);
  const here = history.docs.filter((d) => d.type !== 'invoice' && recordLinks(d).propertyId === p.id);
  // The appliances are the ones on the newest record started for this home.
  const latest = here[0] ? gsrFromContent(here[0].content) : null;
  const kind: RecordKind = p.rented || c.kind === 'landlord' || c.kind === 'agent' ? 'landlord' : 'homeowner';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={propertyAddress(p)} sub={c.name} back={{ href: `/inbox/customers/${c.id}`, label: c.name }} />
      {certs && (
        <section className="mx-4 mt-4 rounded-[12px] bg-white p-4">
          <p className={`text-[17px] font-semibold ${badge === 'overdue' ? 'text-alarm' : badge === 'due' ? 'text-ochre-ink' : 'text-van'}`} data-testid="next-due">
            {next ? `${badge === 'overdue' ? 'Next record was due' : 'Next record due'} ${longDate(next)}` : 'No record sent yet'}
          </p>
          {(p.tenantName || p.tenantPhone) && <p className="mt-1 text-dim">Tenant: {p.tenantName}{p.tenantName && p.tenantPhone ? ' · ' : ''}<PhoneLink phone={p.tenantPhone} /></p>}
          <form action={startAction.bind(null, c.id, p.id, kind)} className="mt-3">
            <button className={primaryBtn} data-testid="start-gas-record">Start gas record</button>
          </form>
        </section>
      )}
      {!certs && (p.tenantName || p.tenantPhone) && <p className="mx-4 mt-4 px-4 text-dim">Tenant: {p.tenantName}{p.tenantName && p.tenantPhone ? ' · ' : ''}<PhoneLink phone={p.tenantPhone} /></p>}

      <Group title="Appliances" testId="property-appliances">
        {latest && latest.appliances.length > 0
          ? latest.appliances.map((a, i) => <StaticRow key={i} title={[a.type, a.make, a.model].filter(Boolean).join(' ') || 'Appliance'} sub={a.location || undefined} />)
          : <StaticRow title="None yet" sub="They're added on the first gas record" />}
      </Group>

      {certs && (
        <Group title="Certificates" testId="property-certificates">
          {here.length === 0 && <StaticRow title="No records yet" />}
          {here.slice(0, CERTS_SHOWN).map(docRow)}
          <Row href={`/inbox/certificates/new?customer=${c.id}&property=${p.id}`} title="Other record, e.g. boiler service" />
        </Group>
      )}

      <Group>
        <FoldRow title="Gas rate tool" testId="fold-gas-rate"><div className="p-4"><GasRateCalc /></div></FoldRow>
        <Row href={`/inbox/customers/${c.id}/property/${p.id}/edit`} title="Edit details" />
      </Group>
      <AppTabs eng={eng} active="customers" />
    </main>
  );
}
