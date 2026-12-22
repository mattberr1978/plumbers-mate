import type { Customer, Engineer, Property } from '@/db/schema';
import { formatPhone } from '@/domain/customer';
import { isFeatureOn } from '@/server/features';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { savePropertyAction } from '../../../actions';
import { PropertyFields, bigBtn, card } from '../../../fields';

/** Add a property (p null) or change one: the form and its Save button. */
export function PropertyForm({ eng, c, p, then, error }: { eng: Engineer; c: Customer; p: Property | null; then?: string; error?: string }) {
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={p ? 'Edit property' : c.kind === 'landlord' ? 'Add their property' : 'Add a property'} sub={c.name} back={p ? { href: `/inbox/customers/${c.id}/property/${p.id}`, label: 'Property' } : { href: `/inbox/customers/${c.id}`, label: c.name }} />
      <form action={savePropertyAction.bind(null, c.id, p?.id ?? null)} className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-alarm-soft px-3.5 py-2.5 font-bold text-alarm">{error}</p>}
        {then === 'record' && <input type="hidden" name="then" value="record" />}
        <div className={card}>
          <PropertyFields
            same={!p && c.kind === 'homeowner'}
            value={p ? { line1: p.address, line2: p.line2, town: p.town, postcode: p.postcode } : {}}
            rented={p ? p.rented : c.kind === 'landlord' || c.kind === 'agent'}
            tenantName={p?.tenantName} tenantPhone={formatPhone(p?.tenantPhone)}
            finder={isFeatureOn(eng, 'addressFinder')}
          />
        </div>
        <button className={`${bigBtn} bg-van text-white`}>Save property</button>
      </form>
      <AppTabs eng={eng} active="customers" />
    </main>
  );
}
