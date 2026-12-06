import { ChevronDown } from 'lucide-react';
import { nbCard, nbH2, nbKicker } from '@/components/site/notebook';

/** Common questions as plain open/close rows on a notebook card (no JavaScript). The matching FAQ schema is added by the page. */
export default function Faq({ faqs }: { faqs: { q: string; a: string }[] }) {
  return (
    <section id="faq" aria-labelledby="faq-h" className="scroll-mt-24">
      <div className="mx-auto max-w-3xl px-5 py-14">
        <p className={nbKicker}>Good to know</p>
        <h2 id="faq-h" className={nbH2}>Questions people ask</h2>
        <div className={`${nbCard} divide-y-2 divide-dashed divide-grid px-5`}>
          {faqs.map(({ q, a }) => (
            <details key={q} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-nb-head text-[22px] leading-[26px] font-extrabold uppercase [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown className="size-6 shrink-0 text-nb-ink transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
              </summary>
              <p className="max-w-prose pb-5 text-nb-dim">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
