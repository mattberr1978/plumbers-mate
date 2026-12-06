import type { SiteStatusTone } from '@/server/site-data';

const DOT: Record<SiteStatusTone, string> = { free: 'bg-[#4ade80]', busy: 'bg-accent', away: 'bg-on-ink-muted' };

/** "Gary's on a job – he'll call you back after 3pm": a small live line on the dark hero. */
export default function StatusLine({ text, tone }: { text: string; tone: SiteStatusTone }) {
  return (
    <p data-testid="site-status" className="mt-6 inline-flex items-center gap-2.5 rounded-full bg-white/10 px-4 py-2 text-[15px] font-semibold text-cream">
      <span className={`size-2.5 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden="true" />
      {text}
    </p>
  );
}
