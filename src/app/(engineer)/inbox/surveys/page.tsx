import Link from 'next/link';
import { redirect } from 'next/navigation';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ChevronRight } from 'lucide-react';
import { getDb } from '@/db/client';
import type { Survey } from '@/db/schema';
import { whenLabel } from '@/components/inbox/bits';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { isDemo } from '@/server/demo';
import { requireEngineer } from '@/server/session';
import { listSurveys, surveysOn } from '@/server/surveys';
import { addSurveyAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Surveys and works orders' };

/** Demo only: fictional works orders to try it with (no real agents, addresses or tenants). */
const EXAMPLES = [
  { key: 'lewisham', label: 'Lewisham Lettings order', file: 'lewisham-lettings-order.txt' },
  { key: 'riverside', label: 'Riverside Homes survey', file: 'riverside-homes-survey.txt' },
  { key: 'two', label: 'Two orders in one', file: 'two-orders.txt' },
];
function example(key?: string): string {
  const ex = EXAMPLES.find((e) => e.key === key);
  if (!ex) return '';
  try { return readFileSync(path.join(process.cwd(), 'data/demo-surveys', ex.file), 'utf8'); } catch { return ''; }
}

function title(s: Survey): string {
  const first = s.read[0];
  if (!first) return 'Couldn’t read this one';
  const refs = s.read.map((o) => o.orderRef).filter(Boolean);
  return [first.client || 'Works order', refs.length ? refs.join(', ') : null].filter(Boolean).join(' · ');
}

function sub(s: Survey): string {
  const made = s.jobIds.filter(Boolean).length;
  const orders = Math.max(s.read.length, 1);
  const state = s.status === 'job_created' ? (orders > 1 ? `${orders} jobs made` : 'Job made') : made ? `${made} of ${orders} jobs made` : s.read.length ? 'New – check it and make the job' : 'New – add the details yourself';
  return `${whenLabel(s.createdAt)} · ${state}`;
}

/** L3: works orders, surveys and materials lists from agents and housing associations – add one, then check it. */
export default async function SurveysPage({ searchParams }: { searchParams: Promise<{ error?: string; example?: string }> }) {
  const { error, example: ex } = await searchParams;
  const eng = await requireEngineer();
  if (!surveysOn(eng)) redirect('/inbox');
  const list = await listSurveys(await getDb(), eng.id);
  const demo = isDemo();
  const prefill = demo ? example(ex) : '';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Surveys and works orders" sub="From letting agents and housing associations" back={{ href: '/inbox/paperwork', label: 'Paperwork' }} />
      <div className="space-y-5 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}

        <form action={addSurveyAction} className="space-y-3 rounded-[12px] bg-white p-4" data-testid="add-survey">
          <h2 className="font-cond text-[22px] font-semibold">Add a survey</h2>
          <p className="text-[15px] text-dim">Upload the PDF or photos, or paste the email. You check everything before it becomes a job.</p>
          <label className="block">
            <span className="font-semibold">PDF</span>
            <input type="file" name="pdf" accept="application/pdf,.pdf" className="mt-1 block w-full text-base file:mr-3 file:min-h-12 file:rounded-[12px] file:border-2 file:border-steel file:bg-white file:px-3 file:font-bold" />
          </label>
          <label className="block">
            <span className="font-semibold">Or photos (up to 6)</span>
            <input type="file" name="photos" accept="image/*" multiple className="mt-1 block w-full text-base file:mr-3 file:min-h-12 file:rounded-[12px] file:border-2 file:border-steel file:bg-white file:px-3 file:font-bold" />
          </label>
          <label className="block">
            <span className="font-semibold">Or paste the text</span>
            <textarea key={ex ?? "none"} name="text" rows={6} defaultValue={prefill} maxLength={20000} className="mt-1 w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-base" />
          </label>
          {demo && (
            <p className="text-[15px] text-dim">
              Try an example:{' '}
              {EXAMPLES.map((e, i) => (
                <span key={e.key}>{i > 0 && ' · '}<Link href={`/inbox/surveys?example=${e.key}`} className="inline-flex min-h-11 items-center font-bold text-van underline">{e.label}</Link></span>
              ))}
            </p>
          )}
          <button className="flex h-[58px] w-full items-center justify-center rounded-[14px] bg-van text-[19px] font-bold text-white">Read it</button>
        </form>

        {list.length > 0 && (
          <section>
            <h2 className="mb-1.5 font-cond text-[22px] font-semibold">Added</h2>
            <ul className="overflow-hidden rounded-[12px]" data-testid="survey-list">
              {list.map((s) => (
                <li key={s.id}>
                  <Link href={`/inbox/surveys/${s.id}`} className="flex min-h-[64px] items-center justify-between gap-3 border-b border-steel bg-white px-4 py-3">
                    <span className="min-w-0">
                      <span className="block truncate text-[17px] font-bold">{title(s)}</span>
                      <span className={`block text-[14.5px] ${s.status === 'new' ? 'font-bold text-ochre-ink' : 'text-dim'}`}>{sub(s)}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
