import { Camera } from 'lucide-react';
import type { Branding } from '@/domain/types';
import { nbCard, nbH2, nbKicker } from '@/components/site/notebook';

/**
 * Real job photos the engineer has chosen (W2). Hidden until there are some;
 * the demo shows where they will go instead of stock pictures.
 */
export default function RecentWork({ photos, demo, first }: { photos: NonNullable<Branding['workPhotos']>; demo: boolean; first: string }) {
  if (photos.length === 0 && !demo) return null;
  return (
    <section id="recent-work" aria-labelledby="work-h" className="scroll-mt-24">
      <div className="mx-auto max-w-6xl px-5 py-14">
        <p className={nbKicker}>From {first}’s phone</p>
        <h2 id="work-h" className={nbH2}>Recent work</h2>
        {photos.length === 0 ? (
          <div className="flex items-center gap-4 rounded-[14px] border-2 border-dashed border-nb-ink bg-white/70 p-6 text-nb-dim">
            <Camera className="size-7 shrink-0 text-nb-ink" aria-hidden="true" />
            <p className="text-[15px]">Your job photos appear here. Pick the ones you’re proud of from your inbox and they show up on your website.</p>
          </div>
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {photos.slice(0, 6).map((p) => (
              <li key={p.url} className={`${nbCard} overflow-hidden`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded job photos, sized and lazy */}
                <img src={p.url} alt={p.caption} width={p.width ?? 600} height={p.height ?? 450} loading="lazy" decoding="async" className="aspect-[4/3] w-full border-b-2 border-nb-ink object-cover" />
                <p className="px-4 py-3 text-[15px]">{p.caption}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
