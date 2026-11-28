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
