'use client';

import { useActionState } from 'react';
import { loginAction, type LoginState } from './actions';

export default function CodeLogin() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, { step: 'mobile', mobile: '' });
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="font-cond text-[38px] leading-none font-bold">Your enquiries</h1>
        <p className="mt-2 text-dim">Log in with the mobile number your business uses.</p>
      </div>
      <form action={action} className="space-y-4">
        {state.step === 'mobile' ? (
          <label className="block">
            <span className="text-sm font-medium">Mobile number</span>
            <input name="mobile" type="tel" inputMode="tel" autoComplete="tel" required defaultValue={state.mobile} className="mt-1 w-full rounded-[12px] border-2 border-steel px-4 py-3 text-lg" placeholder="07700 900200" />
          </label>
        ) : (
          <>
            <input type="hidden" name="mobile" value={state.mobile} />
            <label className="block">
              <span className="text-sm font-medium">6-digit code sent to {state.mobile}</span>
              <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus className="mt-1 w-full rounded-[12px] border-2 border-steel px-4 py-3 text-center text-2xl tracking-[0.5em]" />
            </label>
          </>
        )}
        {state.error && <p role="alert" className="text-sm text-alarm">{state.error}</p>}
        <button disabled={pending} className="min-h-12 w-full rounded-[12px] bg-van px-4 py-3 text-lg font-bold text-white disabled:opacity-50">
          {state.step === 'mobile' ? 'Text me a code' : 'Log in'}
        </button>
        {state.step === 'code' && <a href="/login" className="block text-center text-sm underline">Use a different number</a>}
      </form>
    </main>
  );
}
