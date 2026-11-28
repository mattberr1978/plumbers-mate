'use client';

import { useState, useTransition } from 'react';
import { callBackAction } from '../actions';

export default function CallBackButton({ id, disabled }: { id: string; disabled: boolean }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <button
        disabled={disabled || pending}
        onClick={() => start(async () => setMsg((await callBackAction(id)).message))}
        className="min-h-14 w-full rounded-xl bg-green-600 px-4 text-lg font-bold text-white disabled:opacity-40"
      >
        📞 {disabled ? 'No number to call' : pending ? 'Calling…' : 'Call back'}
      </button>
      {msg && <p role="status" className="mt-2 text-center text-sm text-slate-700">{msg}</p>}
    </div>
  );
}
