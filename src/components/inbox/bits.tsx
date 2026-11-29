import { PoundSterling } from 'lucide-react';
import type { TravelBand } from '@/domain/travel';

const BAND_STYLE: Record<TravelBand, string> = {
  green: 'bg-green-100 text-green-800',
  amber: 'bg-amber-100 text-amber-900',
  red: 'bg-red-100 text-red-800',
  outside: 'bg-slate-200 text-slate-700',
  unknown: 'bg-slate-100 text-slate-500',
};

export function TravelPill({ band, minutes }: { band: TravelBand; minutes: number | null }) {
  const label = band === 'outside' ? 'Outside area' : minutes === null ? '?' : `${minutes} min`;
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-semibold ${BAND_STYLE[band]}`}>🚐 {label}</span>;
}

export const URGENCY_BORDER: Record<number, string> = {
  1: 'border-l-red-600',
  2: 'border-l-orange-500',
  3: 'border-l-blue-500',
  4: 'border-l-slate-400',
  5: 'border-l-slate-300',
};

export function whenLabel(d: Date, now = new Date()): string {
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o }).format(d);
  const day = (x: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', dateStyle: 'short' }).format(x);
  const time = fmt({ hour: '2-digit', minute: '2-digit' });
  if (day(d) === day(now)) return `Today ${time}`;
  if (day(d) === day(new Date(now.getTime() - 86400000))) return `Yesterday ${time}`;
  return `${fmt({ weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}

const FLAG_META: Record<string, { label: string; cls: string; icon?: typeof PoundSterling }> = {
  gas_smell: { label: '⚠ Gas smell', cls: 'bg-red-600 text-white' },
  big_job: { label: 'Big job', icon: PoundSterling, cls: 'bg-orange-500 text-white' },
  no_heat: { label: 'No heat', cls: 'bg-red-100 text-red-900' },
  leak: { label: 'Leak', cls: 'bg-sky-100 text-sky-900' },
  vulnerable: { label: 'Vulnerable', cls: 'bg-purple-100 text-purple-900' },
};

export function FlagBadges({ flags }: { flags: string[] }) {
  if (!flags.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {flags.map((f) => <span key={f} className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-bold ${FLAG_META[f]?.cls ?? 'bg-slate-100'}`}>{(() => { const Icon = FLAG_META[f]?.icon; return Icon ? <Icon aria-hidden className="mr-0.5 inline h-3.5 w-3.5 align-[-2px]" /> : null; })()}{FLAG_META[f]?.label ?? f}</span>)}
    </span>
  );
}
