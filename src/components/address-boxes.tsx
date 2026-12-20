import type { AddressParts } from '@/domain/customer';
import { AddressField } from './address-field';

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';

/**
 * The same four address boxes everywhere an address is typed: house number and street · line 2 (optional) ·
 * town or city · postcode. Field names are `${prefix}line1`, `${prefix}line2`, `${prefix}town`, `${prefix}postcode`
 * (read them back with addressParts(form, prefix)). With `finder` (the addressFinder flag, checked by the page) the
 * same boxes come with a postcode search above them (A2).
 */
export function AddressBoxes({ prefix = '', value = {}, legend, required = false, finder = false, fold = false }: { prefix?: string; value?: AddressParts; legend?: string; required?: boolean; finder?: boolean; fold?: boolean }) {
  if (finder) {
    const names = { line1: `${prefix}line1`, line2: `${prefix}line2`, town: `${prefix}town`, postcode: `${prefix}postcode` };
    return <AddressField names={names} value={value} legend={legend} required={required} fold={fold} />;
  }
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
