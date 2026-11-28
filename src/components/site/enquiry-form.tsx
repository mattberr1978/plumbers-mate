'use client';

import { useActionState, useState } from 'react';
import InstallFields, { PhotoInputs } from '@/components/install-fields';
import { sendEnquiry, type EnquiryFormState } from '@/app/site/[slug]/actions';

const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-600';

const JOBS = [
  { value: 'no_heat', label: 'No heating or hot water' },
  { value: 'install', label: 'New boiler / boiler quote' },
  { value: 'service_cert', label: 'Boiler service or landlord gas safety certificate' },
  { value: 'plumbing', label: 'Other plumbing' },
  { value: 'other', label: 'Something else' },
];

function Err({ msg, id }: { msg?: string; id: string }) {
  return msg ? <p id={id} className="mt-1 text-sm font-medium text-red-700">{msg}</p> : null;
}

export default function EnquiryForm({ slug, first, callbackFrom }: { slug: string; first: string; callbackFrom: string }) {
  const [state, action, pending] = useActionState<EnquiryFormState, FormData>(sendEnquiry.bind(null, slug), { ok: false, errors: {} });
  const [job, setJob] = useState('');
  const e = state.errors;

  if (state.ok) {
    return (
      <div role="status" className="rounded-2xl border border-green-200 bg-green-50 p-6">
        <p className="text-lg font-bold text-green-800">Thanks – {first} has your details.</p>
        <p className="mt-1 text-slate-700">You’ll get a text to confirm, and {first} will call you back after {callbackFrom}.</p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="hidden" aria-hidden="true">
        <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label className="block font-medium">Your name
        <input name="name" autoComplete="name" required className={field} aria-invalid={!!e.name} aria-describedby="err-name" />
        <Err id="err-name" msg={e.name} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block font-medium">Phone
          <input name="phone" type="tel" inputMode="tel" autoComplete="tel" required className={field} aria-invalid={!!e.phone} aria-describedby="err-phone" />
          <Err id="err-phone" msg={e.phone} />
        </label>
        <label className="block font-medium">Postcode
          <input name="postcode" autoComplete="postal-code" required className={`${field} uppercase`} aria-invalid={!!e.postcode} aria-describedby="err-postcode" />
          <Err id="err-postcode" msg={e.postcode} />
        </label>
      </div>
      <label className="block font-medium">What do you need?
        <select name="jobType" required value={job} onChange={(ev) => setJob(ev.target.value)} className={field} aria-invalid={!!e.jobType} aria-describedby="err-job">
          <option value="" disabled>Choose…</option>
          {JOBS.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
        </select>
        <Err id="err-job" msg={e.jobType} />
      </label>
      {job === 'install' && (
        <fieldset className="space-y-4 rounded-2xl border border-orange-200 bg-orange-50/50 p-4">
          <legend className="px-1 font-semibold">About your current boiler</legend>
          <InstallFields />
          <p className="font-medium">Photos help with an accurate quote (optional)</p>
          <PhotoInputs remaining={6} />
          <Err id="err-install" msg={e.install ?? e.photos} />
        </fieldset>
      )}
      <label className="block font-medium">Anything else? <span className="font-normal text-slate-500">(optional)</span>
        <textarea name="message" rows={3} maxLength={2000} className={field} />
      </label>
      <Err id="err-form" msg={e.form} />
      <button disabled={pending} className="min-h-14 w-full rounded-xl bg-orange-600 px-6 text-lg font-bold text-white hover:bg-orange-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-300 disabled:opacity-60 sm:w-auto">
        {pending ? 'Sending…' : `Send to ${first}`}
      </button>
    </form>
  );
}
