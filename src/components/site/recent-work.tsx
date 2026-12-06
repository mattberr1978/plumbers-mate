import { Camera } from 'lucide-react';
import type { Branding } from '@/domain/types';

const h2 = 'font-display text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] text-ink md:text-[40px] md:leading-[46px]';

/**
 * Real job photos the engineer has chosen (W2). Hidden until there are some;
 * the demo shows where they will go instead of stock pictures.
 */
export default function RecentWork({ photos, demo }: { photos: NonNullable<Branding['workPhotos']>; demo: boolean }) {
  if (photos.length === 0 && !demo) return null;
  return (
    <section id="recent-work" aria-labelledby="work-h" className="scroll-mt-20">
      <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
        <h2 id="work-h" className={h2}>Recent work</h2>
        {photos.length === 0 ? (
          <div className="mt-8 flex items-center gap-4 rounded-lg border-2 border-dashed border-line p-6 text-muted">
            <Camera className="size-7 shrink-0 text-primary" aria-hidden="true" />
            <p className="text-[15px]">Your job photos appear here. Pick the ones you’re proud of from your inbox and they show up on your website.</p>
          </div>
        ) : (
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {photos.slice(0, 6).map((p) => (
              <li key={p.url} className="overflow-hidden rounded-lg border border-line bg-paper">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded job photos, sized and lazy */}
                <img src={p.url} alt={p.caption} width={p.width ?? 600} height={p.height ?? 450} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
                <p className="px-4 py-3 text-[15px] text-ink">{p.caption}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
