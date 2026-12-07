'use client';

import { useActionState, useEffect, useRef } from 'react';
import { postGuestUpdateAction, type GuestState } from './actions';

const btn = 'min-h-14 w-full rounded-xl font-nb-head text-lg font-extrabold uppercase tracking-[0.04em] disabled:opacity-50';

/** The guest's update box: a few words, photos, and "Mark my part done". */
export default function GuestForm({ token, first, photosLeft, done }: { token: string; first: string; photosLeft: number; done: boolean }) {
  const [state, action, pending] = useActionState<GuestState, FormData>(postGuestUpdateAction.bind(null, token), { ok: false });
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) formRef.current?.reset(); }, [state]);
  return (
    <form ref={formRef} action={action} className="space-y-4">
      <label className="block">
        <span className="block font-nb-head text-[15px] font-semibold tracking-[0.08em] text-nb-dim uppercase">Update for {first}</span>
        <textarea name="text" rows={3} maxLength={2000} placeholder="What you’ve done, or anything Gary needs to know" className="mt-1 w-full rounded-[10px] border-2 border-nb-ink bg-tag p-3 text-[17px]" />
      </label>
      {photosLeft > 0 ? (
        <label className="block rounded-[10px] border-2 border-dashed border-nb-ink bg-white p-3 text-center font-bold">
          📷 Add photos <span className="font-normal text-nb-dim">(up to {photosLeft} more)</span>
          <input name="photos" type="file" accept="image/*" multiple className="mt-2 block w-full text-sm font-normal" />
        </label>
      ) : <p className="text-[15px] text-nb-dim">You’ve sent the most photos (6) – thank you.</p>}
      {state.error && <p role="alert" className="rounded-[10px] bg-red-50 p-3 font-bold text-[#991b1b]">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-[10px] border-2 border-safe bg-tag p-3 font-bold text-safe">{state.done ? `Thanks – ${first} knows your part is done.` : `Sent – ${first} can see it.`}</p>}
      <button disabled={pending} className={`${btn} bg-nb-ink text-white`}>{pending ? 'Sending…' : 'Send update'}</button>
      {!done && <button name="done" value="1" disabled={pending} className={`${btn} border-2 border-safe bg-tag text-safe`}>Mark my part done</button>}
    </form>
  );
}
