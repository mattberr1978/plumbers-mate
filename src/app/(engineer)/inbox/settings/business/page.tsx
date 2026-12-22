import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Check, ChevronRight } from 'lucide-react';
import { getDb } from '@/db/client';
import { businessChecklist, getSavedBusiness } from '@/server/business';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, moreHub } from '@/components/inbox/tabs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Business details' };

/** UX3: Business details as a short checklist – four rows, each ticked when complete, each opening its own short page. */
export default async function BusinessPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const { saved } = await searchParams;
  const rows = businessChecklist(await getSavedBusiness(await getDb(), eng.id));
  const savedRow = rows.find((r) => r.key === saved);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Business details" sub="Printed at the top of every certificate and invoice" back={moreHub(eng)} />
      <div className="space-y-4 px-[18px] pt-4">
        {savedRow && <p role="status" className="rounded-[12px] bg-white p-4 font-semibold text-van">Saved ✓ <span className="font-normal text-dim">{savedRow.title}</span></p>}
        <ul className="overflow-hidden rounded-[12px] bg-white" data-testid="business-checklist">
          {rows.map((r) => (
            <li key={r.key} className="border-b border-steel last:border-b-0">
              <Link href={r.href} className="flex min-h-[64px] items-center gap-3 px-4 py-3" data-done={r.done ? 'yes' : 'no'}>
                <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${r.done ? 'border-van bg-van text-white' : 'border-steel'}`}>{r.done && <Check className="size-4" strokeWidth={3} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-bold" data-testid="business-row-title">{r.title}<span className="sr-only">{r.done ? ' – done' : ' – to do'}</span></span>
                  <span className={`block truncate text-[14.5px] ${r.done || r.key === 'logo' ? 'text-dim' : 'font-bold text-ochre-ink'}`}>{r.sub}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
