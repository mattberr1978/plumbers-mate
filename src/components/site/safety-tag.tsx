/**
 * The tilted safety tag in the hero (W3). It is an EXAMPLE of what a customer gets after a check –
 * labelled as such, never a real customer's record.
 */
export default function SafetyTag({ first, area, gasSafeNumber }: { first: string; area?: string; gasSafeNumber: string }) {
  const k = 'font-nb-head text-[13px] leading-none font-semibold tracking-[0.14em] uppercase';
  return (
    <figure aria-labelledby="safety-tag-caption" className="relative w-full max-w-[320px] -rotate-3 justify-self-center rounded-[14px] border-t-[10px] border-safe bg-tag px-5 pt-[18px] pb-4 text-nb-ink shadow-[0_18px_40px_rgb(0_0_0/0.35)]">
      <span className="absolute top-2.5 right-4 size-4 rounded-full border-[3px] border-grid bg-notebook" aria-hidden="true" />
      <figcaption id="safety-tag-caption" className={`${k} pr-6 text-nb-dim`}>
        Example · What you get after every check{area ? <span className="sr-only"> in {area}</span> : null}
      </figcaption>
      <p className="mt-2 font-nb-head text-[44px] leading-none font-extrabold">20 mbar <span className="text-safe" aria-hidden="true">✓</span></p>
      <p className={`${k} mt-1 text-safe`}>Safe to use</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1.5 text-[15px] leading-[20px]">
        <dt className="text-nb-dim">Gas tightness</dt><dd className="text-right font-bold">Pass</dd>
        <dt className="text-nb-dim">Flue checks</dt><dd className="text-right font-bold">Pass</dd>
        <dt className="text-nb-dim">CO alarm</dt><dd className="text-right font-bold">Fitted <span aria-hidden="true">✓</span></dd>
      </dl>
      <p className="mt-3 border-t border-dashed border-grid pt-2 font-nb-head text-[14px] font-semibold tracking-[0.1em] text-nb-dim uppercase">
        Checked by {first} · Gas Safe {gasSafeNumber}
      </p>
    </figure>
  );
}
