import { ChevronDown } from 'lucide-react';

const h2 = 'font-display text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] text-ink md:text-[40px] md:leading-[46px]';

/** Common questions as plain open/close rows (no JavaScript). The matching FAQ schema is added by the page. */
export default function Faq({ faqs }: { faqs: { q: string; a: string }[] }) {
  return (
    <section id="faq" aria-labelledby="faq-h" className="scroll-mt-20 border-y border-line bg-paper">
      <div className="mx-auto max-w-3xl px-5 py-16 md:py-20">
        <h2 id="faq-h" className={h2}>Questions people ask</h2>
        <div className="mt-8 divide-y divide-line border-y border-line">
          {faqs.map(({ q, a }) => (
            <details key={q} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-[20px] leading-[26px] font-bold text-ink focus:outline-none focus-visible:ring-[3px] focus-visible:ring-accent [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown className="size-5 shrink-0 text-primary transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="max-w-prose pb-5 text-body">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
