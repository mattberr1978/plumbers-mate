'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { HEARD_ABOUT } from '@/domain/heard-about';
import InstallFields, { BoilerPhotoInputs, PhotoInputs } from '@/components/install-fields';
import { sendEnquiry, type EnquiryFormState } from '@/app/site/[slug]/actions';

const field = 'mt-1 w-full min-h-12 rounded-sm border border-line bg-paper px-3 py-3 text-base text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const JOBS = [
  { value: 'no_heat', label: 'No heating or hot water' },
  { value: 'install', label: 'New boiler / boiler quote' },
  { value: 'service_cert', label: 'Boiler service or landlord gas safety certificate' },
  { value: 'plumbing', label: 'Other plumbing' },
  { value: 'other', label: 'Something else' },
];

function Err({ msg, id }: { msg?: string; id: string }) {
  return msg ? <p id={id} tabIndex={-1} role="alert" className="mt-1 text-[15px] font-semibold text-[#991b1b] focus:outline-none">{msg}</p> : null;
}

export default function EnquiryForm({ slug, first, callbackFrom, askHeardAbout = false, boilerPhotos = false }: { slug: string; first: string; callbackFrom: string; askHeardAbout?: boolean; boilerPhotos?: boolean }) {
  const [state, action, pending] = useActionState<EnquiryFormState, FormData>(sendEnquiry.bind(null, slug), { ok: false, errors: {} });
  const [job, setJob] = useState('');
  const e = state.errors;
  const formRef = useRef<HTMLFormElement>(null);

  // Quote buttons (data-quote) pre-pick "New boiler"; so does ?job=install in the link.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('job') === 'install') setJob('install');
    const onClick = (ev: MouseEvent) => {
      if ((ev.target as Element | null)?.closest?.('[data-quote]')) setJob('install');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // After a failed send, take the person to the first thing to fix.
  useEffect(() => {
    if (state.ok) { window.dispatchEvent(new Event('enquiry-sent')); return; }
    if (!Object.keys(state.errors).length) return;
    const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? document.getElementById('err-form') ?? document.getElementById('err-install');
    target?.focus();
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [state]);

  if (state.ok) {
    return (
      <div role="status" className="rounded-lg border border-green-200 bg-[#f0fdf4] p-6">
        <p className="font-display text-xl font-bold text-[#166534]">Thanks – {first} has your details.</p>
        <p className="mt-1 text-body">You’ll get a text to confirm, and {first} will call you back after {callbackFrom}.</p>
      </div>
    );
  }

  return (
    <form ref={formRef} action={action} className="space-y-4" noValidate>
      <div className="hidden" aria-hidden="true">
        <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label className="block font-semibold text-ink">Your name
        <input name="name" autoComplete="name" required className={field} aria-invalid={!!e.name} aria-describedby="err-name" />
        <Err id="err-name" msg={e.name} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block font-semibold text-ink">Phone
          <input name="phone" type="tel" inputMode="tel" autoComplete="tel" required className={field} aria-invalid={!!e.phone} aria-describedby="err-phone" />
          <Err id="err-phone" msg={e.phone} />
        </label>
        <label className="block font-semibold text-ink">Postcode
          <input name="postcode" autoComplete="postal-code" required className={`${field} uppercase`} aria-invalid={!!e.postcode} aria-describedby="err-postcode" />
          <Err id="err-postcode" msg={e.postcode} />
        </label>
      </div>
      <label className="block font-semibold text-ink">What do you need?
        <select name="jobType" required value={job} onChange={(ev) => setJob(ev.target.value)} className={field} aria-invalid={!!e.jobType} aria-describedby="err-job">
          <option value="" disabled>Choose…</option>
          {JOBS.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
        </select>
        <Err id="err-job" msg={e.jobType} />
      </label>
      {job === 'install' && (
        <fieldset className="space-y-4 rounded-lg border border-[#f6d2b8] bg-primary-soft p-4">
          <legend className="px-1 font-semibold">About your current boiler</legend>
          <InstallFields />
          <p className="font-medium">Photos help with an accurate quote (optional)</p>
          {boilerPhotos ? <BoilerPhotoInputs remaining={6} /> : <PhotoInputs remaining={6} />}
          <Err id="err-install" msg={e.install ?? e.photos} />
        </fieldset>
      )}
      {boilerPhotos && (job === 'no_heat' || job === 'service_cert') && (
        <fieldset className="space-y-3 rounded-lg border border-[#f6d2b8] bg-primary-soft p-4">
          <legend className="px-1 font-semibold">Photos of your boiler help (optional)</legend>
          <BoilerPhotoInputs remaining={6} />
          <Err id="err-photos" msg={e.photos} />
        </fieldset>
      )}
      <label className="block font-semibold text-ink">Anything else? <span className="font-normal text-slate-500">(optional)</span>
        <textarea name="message" rows={3} maxLength={2000} className={field} />
      </label>
      {askHeardAbout && (
        <label className="block font-semibold text-ink">How did you hear about us? <span className="font-normal text-slate-500">(optional)</span>
          <select name="heardAbout" defaultValue="" className={field}>
            <option value="">Choose…</option>
            {HEARD_ABOUT.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
          </select>
        </label>
      )}
      <Err id="err-form" msg={e.form} />
      <button disabled={pending} className="min-h-14 w-full rounded-md bg-primary px-6 text-lg font-bold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-[3px] focus-visible:ring-accent focus-visible:ring-offset-2 disabled:opacity-60 sm:w-auto">
        {pending ? 'Sending…' : `Send to ${first}`}
      </button>
    </form>
  );
}
