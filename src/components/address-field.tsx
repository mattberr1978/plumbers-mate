'use client';

import { useEffect, useRef, useState } from 'react';
import { findAddressesAction } from '@/app/(engineer)/inbox/address-actions';
import { formatAddress, type AddressParts } from '@/domain/customer';
import type { FoundAddress } from '@/providers/types';

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';
type Part = keyof AddressParts;
export type AddressNames = Record<Part, string>;

/**
 * An address with the finder (A2): type the postcode, tap Find address, tap the house – the four boxes below fill in
 * and can still be changed. "Enter it myself" for anything not listed. The boxes are the same named inputs as
 * AddressBoxes, so the forms and server code reading them don't change.
 */
export function AddressField({ names, value = {}, legend, required = false, error, fold = false }: { names: AddressNames; value?: AddressParts; legend?: string; required?: boolean; error?: React.ReactNode; fold?: boolean }) {
  const [parts, setParts] = useState<Record<Part, string>>({ line1: value.line1 ?? '', line2: value.line2 ?? '', town: value.town ?? '', postcode: value.postcode ?? '' });
  const [search, setSearch] = useState(value.postcode ?? '');
  const [found, setFound] = useState<FoundAddress[] | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const line1 = useRef<HTMLInputElement>(null);
  // UX2: with `fold` the four boxes stay out of the way (still in the form) until a house is picked or "Enter it myself".
  const [open, setOpen] = useState(!fold);
  // "Enter it myself" focuses the first box once the boxes are on screen (a timer could fire before they're shown).
  const [focusLine1, setFocusLine1] = useState(false);
  useEffect(() => { if (open && focusLine1) { line1.current?.focus(); setFocusLine1(false); } }, [open, focusLine1]);

  const find = async () => {
    setBusy(true); setMessage(''); setFound(null);
    try {
      const r = await findAddressesAction(search);
      if (!r.ok) setMessage(r.error);
      else if (!r.addresses.length) setMessage(`No addresses found for ${r.postcode} – type it in below.`);
      else { setFound(r.addresses); setSearch(r.postcode); }
    } catch {
      setMessage('Couldn’t look that up just now – type the address in below.');
    } finally {
      setBusy(false);
    }
  };
  const pick = (a: FoundAddress) => { setParts({ line1: a.line1, line2: a.line2, town: a.town, postcode: a.postcode }); setFound(null); setOpen(true); setMessage(`Filled in: ${formatAddress(a)}. You can still change it.`); };
  const myself = () => { setFound(null); setMessage(''); setOpen(true); setFocusLine1(true); };

  const box = (k: Part, label: string, extra: React.ComponentProps<'input'> = {}) => (
    <label className="block"><span className="font-semibold">{label}</span>
      <input name={names[k]} value={parts[k]} onChange={(e) => setParts((p) => ({ ...p, [k]: e.target.value }))} className={input} autoComplete="off" {...extra} />
    </label>
  );
  return (
    <fieldset className="space-y-3">
      {legend && <legend className="mb-1 font-cond text-[20px] font-semibold">{legend}</legend>}
      <div className="space-y-2 rounded-[12px] bg-enamel p-3" data-testid="address-finder">
        <label className="block"><span className="font-semibold">Find by postcode</span>
          <span className="mt-1 flex gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }}
              className={`${input} mt-0 min-w-0 flex-1 uppercase`} autoComplete="off" autoCapitalize="characters" placeholder="SE12 8AA" />
            <button type="button" onClick={find} disabled={busy} className="min-h-12 shrink-0 whitespace-nowrap rounded-[12px] bg-van px-4 text-[17px] font-bold text-white disabled:opacity-60">{busy ? 'Finding…' : 'Find address'}</button>
          </span>
        </label>
        {found && (
          <ul className="max-h-80 space-y-1 overflow-y-auto" aria-label="Pick the address">
            {found.map((a, i) => (
              <li key={i}><button type="button" onClick={() => pick(a)} className="min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-left text-base">{formatAddress(a)}</button></li>
            ))}
          </ul>
        )}
        {message && <p role="status" className="text-sm font-semibold">{message}</p>}
        <button type="button" onClick={myself} className="min-h-12 font-semibold text-van underline underline-offset-2">Enter it myself</button>
      </div>
      <div hidden={!open} className="space-y-3" data-testid="address-boxes">
        {box('line1', 'House number and street', { required, ref: line1 })}
        {error}
        {box('line2', 'Address line 2 (optional)')}
        {box('town', 'Town or city')}
        {box('postcode', 'Postcode', { autoCapitalize: 'characters', className: `${input} block max-w-[12rem] uppercase` })}
      </div>
    </fieldset>
  );
}
