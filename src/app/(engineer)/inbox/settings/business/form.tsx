'use client';

import { useActionState } from 'react';
import type { BusinessDetails } from '@/domain/business';
import { AddressField } from '@/components/address-field';
import { saveBusinessAction, type BusinessState } from './actions';

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base';

export function BusinessForm({ initial, finder = false, accountant = false }: { initial: BusinessDetails; finder?: boolean; accountant?: boolean }) {
  const [state, action, pending] = useActionState<BusinessState, FormData>(saveBusinessAction, { ok: true, errors: {} });
  const field = (name: keyof BusinessDetails, label: string, opts: { hint?: string; type?: string; inputMode?: 'numeric' | 'tel' | 'email' } = {}) => (
    <label className="block">
      <span className="font-semibold">{label}</span>
      {opts.hint && <span className="block text-sm text-dim">{opts.hint}</span>}
      <input name={name} type={opts.type ?? 'text'} inputMode={opts.inputMode} defaultValue={String(initial[name] ?? '')} className={`${input} mt-1`} aria-invalid={!!state.errors[name]} />
      {state.errors[name] && <span className="block text-sm font-semibold text-alarm">{state.errors[name]}</span>}
    </label>
  );
  const box = (name: keyof BusinessDetails, label: string, value: string) => (
    <label className="block"><span className="font-semibold">{label}</span><input name={name} defaultValue={value} className={`${input} mt-1`} autoComplete="off" /></label>
  );
  return (
    <form action={action} className="space-y-6">
      <fieldset className="space-y-3 rounded-[12px] bg-white p-4">
        <legend className="font-cond text-[22px] font-semibold">Your business</legend>
        {field('tradingName', 'Trading name')}
        {field('companyName', 'Limited company name', { hint: 'Leave blank if you’re a sole trader' })}
        {field('companyNumber', 'Company number', { inputMode: 'numeric' })}
        {finder ? (
          <AddressField
            names={{ line1: 'addressLine1', line2: 'addressLine2', town: 'addressTown', postcode: 'addressPostcode' }}
            value={{ line1: initial.addressLine1 || (initial.addressPostcode ? '' : initial.address), line2: initial.addressLine2, town: initial.addressTown, postcode: initial.addressPostcode }}
            legend="Business address"
            error={state.errors.address && <span className="block text-sm font-semibold text-alarm">{state.errors.address}</span>}
          />
        ) : (
        <fieldset className="space-y-3">
          <legend className="font-semibold">Business address</legend>
          {box('addressLine1', 'House number and street', initial.addressLine1 || (initial.addressPostcode ? '' : initial.address))}
          {state.errors.address && <span className="block text-sm font-semibold text-alarm">{state.errors.address}</span>}
          {box('addressLine2', 'Address line 2 (optional)', initial.addressLine2)}
          {box('addressTown', 'Town or city', initial.addressTown)}
          {box('addressPostcode', 'Postcode', initial.addressPostcode)}
        </fieldset>
        )}
        {field('phone', 'Phone', { inputMode: 'tel' })}
        {field('email', 'Email', { inputMode: 'email', type: 'email' })}
        <div className="block">
          <label htmlFor="logoFile" className="font-semibold">Your logo (optional)</label>
          <span className="block text-sm text-dim">A PNG or JPG picture under 1 MB. Printed top right on your documents.</span>
          {initial.logo && (
            <div className="mt-2 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="Your current logo" src={`data:image/${initial.logo.startsWith('/9j') ? 'jpeg' : 'png'};base64,${initial.logo}`} className="max-h-16 max-w-40 rounded border border-steel bg-white" />
              <label className="flex min-h-12 items-center gap-2 font-semibold"><input type="checkbox" name="removeLogo" className="size-6 accent-van" /> Remove it</label>
            </div>
          )}
          <input id="logoFile" name="logoFile" type="file" accept="image/png,image/jpeg" className={`${input} mt-1 py-2`} />
          {state.errors.logoFile && <span className="block text-sm font-semibold text-alarm">{state.errors.logoFile}</span>}
        </div>
      </fieldset>
      <fieldset className="space-y-3 rounded-[12px] bg-white p-4">
        <legend className="font-cond text-[22px] font-semibold">Gas Safe</legend>
        {field('gasSafeNumber', 'Gas Safe registration number', { inputMode: 'numeric' })}
        {field('engineerName', 'Your name, as on your Gas Safe ID card')}
        {field('licenceNumber', 'Licence number (on your ID card)', { inputMode: 'numeric' })}
      </fieldset>
      <fieldset className="space-y-3 rounded-[12px] bg-white p-4">
        <legend className="font-cond text-[22px] font-semibold">Getting paid</legend>
        <p className="text-sm text-dim">Only printed on invoices. Never sent in a text or email.</p>
        {field('bankName', 'Bank')}
        {field('accountName', 'Account name', { hint: 'The name on the account. Leave blank to use your business name' })}
        {field('sortCode', 'Sort code', { inputMode: 'numeric' })}
        {field('accountNumber', 'Account number', { inputMode: 'numeric' })}
        <label className="block">
          <span className="font-semibold">Pay within (days)</span>
          <input name="paymentTermsDays" type="number" inputMode="numeric" min={0} max={120} defaultValue={initial.paymentTermsDays} className={`${input} mt-1`} />
          {state.errors.paymentTermsDays && <span className="block text-sm font-semibold text-alarm">{state.errors.paymentTermsDays}</span>}
        </label>
        <label className="flex min-h-12 items-center gap-3 font-semibold">
          <input type="checkbox" name="vatRegistered" defaultChecked={initial.vatRegistered} className="size-6 accent-van" />
          I’m VAT registered
        </label>
        {field('vatNumber', 'VAT number', { hint: 'Only shown if you’re VAT registered' })}
        {accountant && field('accountantEmail', 'Your accountant’s email (optional)', { hint: 'Used by Invoices → Send to my accountant', inputMode: 'email', type: 'email' })}
      </fieldset>
      {!state.ok && <p role="alert" className="font-semibold text-alarm">Please check the boxes marked above.</p>}
      {state.saved && <p role="status" className="font-semibold text-van">Saved ✓</p>}
      <button disabled={pending} className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">{pending ? 'Saving…' : 'Save my details'}</button>
    </form>
  );
}
