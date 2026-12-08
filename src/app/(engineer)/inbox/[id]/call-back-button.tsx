'use client';

import { useState, useTransition } from 'react';
import { Phone } from 'lucide-react';
import { callBackAction } from '../actions';

export default function CallBackButton({ id, disabled, who, label }: { id: string; disabled: boolean; who: string; label?: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      {msg && <p role="status" className="mb-2 text-center text-[15px] text-van-2">{msg}</p>}
      <button
        disabled={disabled || pending}
        onClick={() => start(async () => setMsg((await callBackAction(id)).message.replace('we’ll put you through', `we’ll put you through to ${who}`)))}
        className="flex h-[58px] w-full items-center justify-center gap-2.5 rounded-[14px] bg-go px-4 text-[19px] font-bold text-white disabled:opacity-40"
      >
        <Phone aria-hidden strokeWidth={2.2} className="size-[22px]" />
        {disabled ? 'No number to call' : pending ? 'Calling…' : label ?? `Call ${who.startsWith('+') ? 'back' : who}`}
      </button>
    </div>
  );
}
