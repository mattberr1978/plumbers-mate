'use client';

import { useFormStatus } from 'react-dom';
import type { ButtonHTMLAttributes } from 'react';

/** A submit button that says "Working…" and can't be tapped twice while its form is being sent. */
export function BusyButton({ children, className = '', busyText = 'Working…', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { busyText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button {...rest} disabled={pending || rest.disabled} aria-busy={pending} className={`${className} ${pending ? 'opacity-70' : ''}`}>
      {pending ? busyText : children}
    </button>
  );
}
