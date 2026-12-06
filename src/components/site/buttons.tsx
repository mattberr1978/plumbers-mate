import { Phone } from 'lucide-react';
import { displayNumber } from '@/server/site';

const focus = 'focus:outline-none focus-visible:ring-[3px] focus-visible:ring-accent focus-visible:ring-offset-2';

export function CallButton({ number, href, className = '', size = 'lg' }: { number: string; href: string; className?: string; size?: 'lg' | 'sm' }) {
  const sz = size === 'lg' ? 'min-h-14 px-6 text-lg' : 'min-h-11 px-4 text-base';
  return (
    <a href={href} className={`inline-flex items-center justify-center gap-2 rounded-md bg-primary font-bold text-white transition-colors hover:bg-primary-hover ${focus} ${sz} ${className}`}>
      <Phone className="size-5" aria-hidden="true" strokeWidth={2.25} />
      <span>{size === 'sm' ? 'Call' : `Call ${displayNumber(number)}`}</span>
    </a>
  );
}

export function SecondaryButton({ href, children, onInk = false, quote = false, className = '' }: { quote?: boolean; href: string; children: React.ReactNode; onInk?: boolean; className?: string }) {
  const colors = onInk ? 'border-cream/70 text-cream hover:bg-white/10' : 'border-ink text-ink hover:bg-ink/5';
  return (
    <a href={href} data-quote={quote ? '' : undefined} className={`inline-flex min-h-14 items-center justify-center rounded-md border-[1.5px] px-6 text-lg font-semibold transition-colors ${colors} ${focus} ${className}`}>
      {children}
    </a>
  );
}
