import { Phone } from 'lucide-react';
import { displayNumber } from '@/server/site';

/* Notebook buttons: condensed caps, pipe yellow with navy text (never white on yellow), or an outline. */
const base = 'inline-flex items-center justify-center gap-2 rounded-xl font-nb-head font-extrabold uppercase tracking-[0.04em] transition-[filter,background-color]';
const tones = {
  pipe: 'bg-pipe text-van hover:brightness-95',
  /** On the navy van panels. */
  outline: 'border-2 border-white text-white hover:bg-white/10',
  /** On the cream paper. */
  ink: 'border-2 border-nb-ink bg-white text-nb-ink hover:bg-notebook',
};
const sizes = { lg: 'min-h-14 px-[22px] text-[20px] leading-none', sm: 'min-h-12 px-[18px] text-[18px] leading-none' };

type Tone = keyof typeof tones;

export function CallButton({ number, href, label, tone = 'pipe', size = 'lg', className = '' }: { number: string; href: string; label?: string; tone?: Tone; size?: 'lg' | 'sm'; className?: string }) {
  return (
    <a href={href} className={`${base} ${tones[tone]} ${sizes[size]} ${className}`}>
      <Phone className="size-5" aria-hidden="true" strokeWidth={2.5} />
      <span>{label ?? `Call ${displayNumber(number)}`}</span>
    </a>
  );
}

export function SecondaryButton({ href, children, tone = 'pipe', quote = false, size = 'lg', className = '' }: { quote?: boolean; href: string; children: React.ReactNode; tone?: Tone; size?: 'lg' | 'sm'; className?: string }) {
  return (
    <a href={href} data-quote={quote ? '' : undefined} className={`${base} ${tones[tone]} ${sizes[size]} ${className}`}>
      {children}
    </a>
  );
}
