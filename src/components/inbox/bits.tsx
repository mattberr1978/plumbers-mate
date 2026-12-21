import { PoundSterling } from 'lucide-react';
import type { TravelBand } from '@/domain/travel';

/** Pipe-tag colour for a job – like colour-coded pipework, priority shows before you read a word. */
export type PipeTone = 'alarm' | 'cold' | 'ochre' | 'none';

export function pipeTone(flags: string[], urgency?: number): PipeTone {
  if (flags.includes('gas_smell') || urgency === 1) return 'alarm';
  if (flags.includes('no_heat') || flags.includes('vulnerable')) return 'cold';
  if (flags.includes('big_job')) return 'ochre';
  return 'none';
}

export const PIPE_BG: Record<PipeTone, string> = {
  alarm: 'pipe-alarm',
  cold: 'bg-cold',
  ochre: 'bg-ochre',
  none: 'bg-transparent',
};

/** Big condensed "12 min" for the right-hand edge of a row. */
export function TravelMinutes({ band, minutes, compact = false }: { band: TravelBand; minutes: number | null; compact?: boolean }) {
  if (compact) {
    if (band === 'outside') return <span className="shrink-0 text-sm text-dim">Outside area</span>;
    if (minutes === null) return null;
    return <span className="shrink-0 font-cond text-xl leading-none font-semibold">{minutes} <span className="font-sans text-[13px] font-normal text-dim">min</span></span>;
  }
  if (band === 'outside') return <span className="text-right text-sm leading-tight text-dim">Outside<br />area</span>;
  if (minutes === null) return null;
  return (
    <span className="text-right">
      <span className="block font-cond text-[30px] leading-[0.9] font-semibold">{minutes}</span>{' '}
      <span className="mt-0.5 block text-[13px] text-dim">min</span>
    </span>
  );
}

export function travelText(band: TravelBand, minutes: number | null): string | null {
  if (band === 'outside') return 'outside your area';
  return minutes === null ? null : `${minutes} min away`;
}

export function whenLabel(d: Date, now = new Date()): string {
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o }).format(d);
  const day = (x: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', dateStyle: 'short' }).format(x);
  const time = fmt({ hour: '2-digit', minute: '2-digit' });
  if (day(d) === day(now)) return `Today ${time}`;
  if (day(d) === day(new Date(now.getTime() - 86400000))) return `Yesterday ${time}`;
  return `${fmt({ weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}

const FLAG_META: Record<string, { label: string; cls: string; icon?: typeof PoundSterling }> = {
  gas_smell: { label: '⚠ Gas smell', cls: 'bg-alarm text-white' },
  big_job: { label: 'Big job', icon: PoundSterling, cls: 'bg-ochre-soft text-ochre-ink' },
  no_heat: { label: 'No heat', cls: 'bg-cold-soft text-cold-ink' },
  leak: { label: 'Leak', cls: 'bg-cold-soft text-cold-ink' },
  vulnerable: { label: 'Vulnerable', cls: 'bg-cold-soft text-cold-ink' },
};

export function FlagBadges({ flags, large = false }: { flags: string[]; large?: boolean }) {
  if (!flags.length) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {flags.map((f) => {
        const Icon = FLAG_META[f]?.icon;
        return (
          <span key={f} className={`whitespace-nowrap rounded font-bold ${large ? 'px-2.5 py-1 text-[15px]' : 'px-2 pt-px pb-0.5 text-[13.5px]'} ${FLAG_META[f]?.cls ?? 'bg-enamel'}`}>
            {Icon && <Icon aria-hidden className="mr-0.5 inline h-3.5 w-3.5 align-[-2px]" />}{FLAG_META[f]?.label ?? f}
          </span>
        );
      })}
    </span>
  );
}
