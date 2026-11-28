'use client';

import { useState, useTransition } from 'react';
import { callBackAction } from '../actions';

export default function CallBackButton({ id, disabled, who }: { id: string; disabled: boolean; who: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <button
        disabled={disabled || pending}
        onClick={() => start(async () => setMsg((await callBackAction(id)).message.replace('we’ll put you through', `we’ll put you through to ${who}`)))}
        className="min-h-14 w-full rounded-xl bg-green-600 px-4 text-lg font-bold text-white disabled:opacity-40"
      >
        📞 {disabled ? 'No number to call' : pending ? 'Calling…' : `Call ${who.startsWith('+') ? 'back' : who}`}
      </button>
      {msg && <p role="status" className="mt-2 text-center text-sm text-slate-700">{msg}</p>}
    </div>
  );
}
