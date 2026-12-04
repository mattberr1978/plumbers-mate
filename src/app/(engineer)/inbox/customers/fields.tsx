import Link from 'next/link';
import { AddressBoxes } from '@/components/address-boxes';
import { CUSTOMER_KINDS, usesCompanyName, type AddressParts, type CustomerKind } from '@/domain/customer';

export const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';
export const bigBtn = 'flex min-h-14 w-full items-center justify-center rounded-[12px] text-[17px] font-bold';
export const card = 'space-y-3 rounded-[12px] bg-white p-4';

const Text = ({ name, label, value, ...rest }: { name: string; label: string; value?: string | null } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value'>) => (
  <label className="block"><span className="font-semibold">{label}</span><input name={name} defaultValue={value ?? ''} className={input} {...rest} /></label>
);

/** "Who are they?" – four big buttons. Each is a link, so the form underneath can fit the kind of customer. */
export function KindButtons({ href, current }: { href: (k: CustomerKind) => string; current?: CustomerKind }) {
  return (
    <ul className="grid grid-cols-2 gap-2" data-testid="who-are-they">
      {CUSTOMER_KINDS.map(([k, label, hint]) => (
        <li key={k}>
          <Link href={href(k)} aria-current={current === k ? 'true' : undefined} className={`flex min-h-20 flex-col justify-center rounded-[12px] border-2 px-3 py-2 ${current === k ? 'border-van bg-van text-white' : 'border-steel bg-white'}`}>
            <b className="text-[18px]">{label}</b>
            <span className={`text-sm ${current === k ? 'text-van-mute' : 'text-dim'}`}>{hint}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export interface CustomerValues { firstName?: string | null; surname?: string | null; companyName?: string | null; landlordName?: string | null; phone?: string | null; email?: string | null; address?: AddressParts }

/** Name, contact and address-for-the-bill boxes, fitted to the kind of customer. */
export function CustomerFields({ kind, value = {}, finder = false }: { kind: CustomerKind; value?: CustomerValues; finder?: boolean }) {
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      <div className={card}>
        {usesCompanyName(kind) ? (
          <>
            <Text name="companyName" label="Company name" value={value.companyName} required autoComplete="off" />
            {kind === 'agent' && <Text name="landlordName" label="Landlord’s name (optional – printed on records)" value={value.landlordName} autoComplete="off" />}
            <p className="text-sm text-dim">{kind === 'agent' ? 'Records and bills go to the agent.' : 'Bills go to them. Jobs are at other addresses – add those as properties.'}</p>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Text name="firstName" label="First name" value={value.firstName} required autoComplete="off" />
            <Text name="surname" label="Surname (optional)" value={value.surname} autoComplete="off" />
          </div>
        )}
        <Text name="phone" label="Mobile" value={value.phone} inputMode="tel" autoComplete="off" />
        <Text name="email" label="Email (optional)" value={value.email} type="email" inputMode="email" autoComplete="off" />
      </div>
      <div className={card}>
        <AddressBoxes prefix="bill_" value={value.address} legend={kind === 'homeowner' ? 'Their address' : 'Address for the bill'} finder={finder} />
      </div>
    </>
  );
}

const hideWhenSame = 'form:has(input[name="same"]:checked) [data-own-address]{display:none}';

/** A property: "Same as their address" switch, its own address boxes, rented, and who lives there. */
export function PropertyFields({ same, value = {}, rented, tenantName, tenantPhone, optional = false, finder = false }: { same: boolean; value?: AddressParts; rented: boolean; tenantName?: string | null; tenantPhone?: string | null; optional?: boolean; finder?: boolean }) {
  return (
    <>
      <style>{hideWhenSame}</style>
      <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="same" value="yes" defaultChecked={same} className="size-6 accent-van" /><span className="font-semibold">Same as their address</span></label>
      <div data-own-address>
        <AddressBoxes prefix="prop_" value={value} legend={optional ? undefined : 'Property address'} finder={finder} />
      </div>
      <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="rented" value="yes" defaultChecked={rented} className="size-6 accent-van" /><span className="font-semibold">It’s rented out</span></label>
      <fieldset className="space-y-3">
        <legend className="font-semibold">Who’s living there? (optional)</legend>
        <Text name="tenantName" label="Tenant name" value={tenantName} autoComplete="off" />
        <Text name="tenantPhone" label="Tenant mobile" value={tenantPhone} inputMode="tel" autoComplete="off" />
      </fieldset>
    </>
  );
}
