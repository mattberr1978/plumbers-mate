'use client';

import { useActionState } from 'react';
import InstallFields, { BoilerPhotoInputs, PhotoInputs } from '@/components/install-fields';
import type { InstallAnswers } from '@/server/install';
import { submitInstall, type InstallState } from './actions';

export default function InstallForm({ token, first, photoCount, answers, photosOnly = false, boilerPhotos = false }: { token: string; first: string; photoCount: number; answers: InstallAnswers | null; photosOnly?: boolean; boilerPhotos?: boolean }) {
  const [state, action, pending] = useActionState<InstallState, FormData>(submitInstall.bind(null, token), { ok: false });
  if (state.ok) {
    return (
      <div className="rounded-2xl bg-green-50 p-6 text-center">
        <p className="text-2xl">✅</p>
        <p className="mt-2 text-lg font-semibold">Thanks – {first} has your details.</p>
        <p className="text-slate-700">{first} will be in touch{photosOnly ? '' : ' about your quote'}. You can open this link again to add more photos.</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-6">
      {!photosOnly && <InstallFields defaults={answers} />}
      <div className="space-y-2">
        <h2 className="font-semibold">Photos {photoCount > 0 && <span className="font-normal text-slate-600">({photoCount} already sent)</span>}</h2>
        {boilerPhotos ? <BoilerPhotoInputs remaining={6 - photoCount} /> : <PhotoInputs remaining={6 - photoCount} />}
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{state.error}</p>}
      <button disabled={pending} className="min-h-14 w-full rounded-xl bg-slate-900 text-lg font-semibold text-white disabled:opacity-50">{pending ? 'Sending…' : 'Send to ' + first}</button>
    </form>
  );
}
