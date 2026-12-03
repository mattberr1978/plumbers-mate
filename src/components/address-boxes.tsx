import type { AddressParts } from '@/domain/customer';

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';

/**
 * The same four address boxes everywhere an address is typed: house number and street · line 2 (optional) ·
 * town or city · postcode. Field names are `${prefix}line1`, `${prefix}line2`, `${prefix}town`, `${prefix}postcode`
 * (read them back with addressParts(form, prefix)). The address finder (A2) can fill these boxes.
 */
export function AddressBoxes({ prefix = '', value = {}, legend, required = false }: { prefix?: string; value?: AddressParts; legend?: string; required?: boolean }) {
  const box = (k: keyof AddressParts, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className="font-semibold">{label}</span><input name={`${prefix}${k}`} defaultValue={value[k] ?? ''} className={input} {...extra} /></label>
  );
  return (
    <fieldset className="space-y-3">
      {legend && <legend className="mb-1 font-cond text-[20px] font-semibold">{legend}</legend>}
      {box('line1', 'House number and street', { required, autoComplete: 'off' })}
      {box('line2', 'Address line 2 (optional)', { autoComplete: 'off' })}
      {box('town', 'Town or city', { autoComplete: 'off' })}
      {box('postcode', 'Postcode', { autoComplete: 'off', autoCapitalize: 'characters', className: `${input} max-w-[12rem] uppercase` })}
    </fieldset>
  );
}
