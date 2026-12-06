import type { SiteStatusTone } from '@/server/site-data';

/* Red is kept for gas emergencies only, so "on a job" is a navy dot; free to talk is green. */
const DOT: Record<SiteStatusTone, string> = { free: 'bg-safe', busy: 'bg-van', away: 'bg-van/50' };

/**
 * The live strip across the very top of the website, in pipe yellow (W3), from W2's live status:
 * "● Gary's on a job – he'll call you back after 3pm", with a "Leave a note" link to the job sheet.
 */
export default function LiveStrip({ text, tone }: { text: string; tone: SiteStatusTone }) {
  return (
    <div data-testid="site-live-strip" className="bg-pipe text-van">
      <div className="mx-auto flex min-h-11 max-w-6xl items-center gap-3 px-5 py-2 font-nb-head text-[15px] leading-[18px] font-semibold tracking-[0.08em] uppercase">
        <p data-testid="site-status" className="flex items-center gap-2.5">
          <span data-testid="site-live-dot" className={`nb-dot size-2.5 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden="true" />
          {text}
        </p>
        <a href="#enquiry" className="ml-auto inline-flex min-h-11 shrink-0 items-center underline underline-offset-[3px]">Leave a note</a>
      </div>
    </div>
  );
}
