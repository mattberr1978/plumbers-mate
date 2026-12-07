import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { PRIORITY_LABELS, emptySurvey, materialLine, type ReadSurvey } from '@/domain/survey';
import { AppHeader } from '@/components/inbox/tabs';
import { requireEngineer } from '@/server/session';
import { duplicateOrder, getSurvey, surveysOn } from '@/server/surveys';
import { createJobAction, dismissSurveyAction } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Check the works order' };

const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';
const area = 'mt-1 w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-base';

function Field({ label, name, value, ...rest }: { label: string; name: string; value: string | null } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'name'>) {
  return (
    <label className="block">
      <span className="font-semibold">{label}</span>
      <input name={name} defaultValue={value ?? ''} autoComplete="off" className={input} {...rest} />
    </label>
  );
}

/**
 * L3 review screen: one card per works order found, every box editable. Nothing becomes a job until Gary taps
 * **Create job**. An order number already on one of his jobs is flagged, with a link, and needs ticking to go ahead.
 */
export default async function SurveyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; order?: string; dup?: string }> }) {
  const { id } = await params;
  const { error, order } = await searchParams;
  const eng = await requireEngineer();
  if (!surveysOn(eng)) redirect('/inbox');
  const db = await getDb();
  const survey = await getSurvey(db, eng.id, id);
  if (!survey || survey.status === 'dismissed') notFound();

  const orders: ReadSurvey[] = survey.read.length ? survey.read : [emptySurvey()];
  const dups = await Promise.all(orders.map((o, i) => (o.orderRef && !survey.jobIds[i] ? duplicateOrder(db, eng.id, o.orderRef) : null)));
  const files = survey.fileKeys;

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-16">
      <AppHeader title="Check the works order" sub="Change anything that’s wrong, then make the job" back={{ href: '/inbox/surveys', label: 'Surveys' }} />
      <div className="space-y-4 px-[18px] pt-4">
        {!survey.read.length && (
          <p className="rounded-[12px] border-l-4 border-ochre bg-white px-3.5 py-2.5 font-bold text-ochre-ink" data-testid="not-read">Couldn’t read this one – add the details yourself.</p>
        )}
        {orders.length > 1 && <p className="rounded-[12px] bg-van px-3.5 py-2.5 text-[17px] font-bold text-white" data-testid="several-orders">This looks like {orders.length} orders – make a job for each.</p>}

        {files.length > 0 && (
          <div className="flex flex-wrap gap-2" data-testid="survey-files">
            {files.map((k, i) => (
              <a key={k} href={`/api/files/${k}`} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center rounded-[12px] border-2 border-steel bg-white px-3.5 font-bold">
                {k.endsWith('.pdf') ? 'Open the PDF' : `Photo ${files.slice(0, i + 1).filter((f) => !f.endsWith('.pdf')).length}`}
              </a>
            ))}
          </div>
        )}

        {orders.map((o, i) => {
          const made = survey.jobIds[i];
          const dup = dups[i];
          const showError = error && order === String(i);
          return (
            <section key={i} id={`order-${i}`} className="rounded-[12px] bg-white p-4" data-testid="survey-order">
              <h2 className="font-cond text-[24px] leading-tight font-bold">{orders.length > 1 ? `Order ${i + 1}: ` : ''}{o.orderRef ?? 'Works order'}</h2>
              {made ? (
                <Link href={`/inbox/${made}`} className="mt-3 flex min-h-12 items-center justify-center rounded-[12px] border-2 border-go font-bold text-go" data-testid="job-made">Job made – open it ›</Link>
              ) : (
                <form action={createJobAction.bind(null, survey.id, i)} className="mt-3 space-y-3">
                  {showError && <p role="alert" className="rounded-[12px] bg-alarm-soft p-3 font-bold text-alarm">{error}</p>}
                  {dup && (
                    <div className="rounded-[12px] border-2 border-alarm p-3" data-testid="duplicate-warning">
                      <p className="font-bold text-alarm">Already a job: {o.orderRef} at {dup.where}</p>
                      <Link href={`/inbox/${dup.enquiryId}`} className="inline-flex min-h-11 items-center font-bold text-van underline">Open that job ›</Link>
                      <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="allowDuplicate" value="yes" className="size-6 accent-van" /><span className="font-semibold">It’s a different job – make it anyway</span></label>
                    </div>
                  )}
                  <Field label="Who sent it" name="client" value={o.client} required placeholder="e.g. Lewisham Lettings Ltd" />
                  <Field label="Their order number" name="orderRef" value={o.orderRef} />
                  <Field label="Job address (house number, street, town)" name="address" value={o.address} required />
                  <Field label="Postcode" name="postcode" value={o.postcode} autoCapitalize="characters" />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Tenant" name="tenantName" value={o.tenantName} />
                    <Field label="Tenant’s phone" name="tenantPhone" value={o.tenantPhone} inputMode="tel" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Needed by" name="targetDate" value={o.targetDate} type="date" />
                    <label className="block">
                      <span className="font-semibold">Priority</span>
                      <select name="priority" defaultValue={o.priority ?? ''} className={input}>
                        <option value="">Not given</option>
                        {Object.entries(PRIORITY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </label>
                  </div>
                  <label className="block">
                    <span className="font-semibold">Works <span className="font-normal text-dim">(one per line)</span></span>
                    <textarea name="works" rows={Math.max(3, o.works.length * 2 + 1)} defaultValue={o.works.join('\n')} className={area} />
                  </label>
                  <label className="block">
                    <span className="font-semibold">Materials <span className="font-normal text-dim">(one per line, e.g. “2 x 15mm valves”)</span></span>
                    <textarea name="materials" rows={Math.max(3, o.materials.length + 1)} defaultValue={o.materials.map(materialLine).join('\n')} className={area} data-testid="materials-box" />
                  </label>
                  <p className="text-sm text-dim">No prices are filled in. The job goes in your inbox as “Not booked yet” – nothing is sent to anyone.</p>
                  <button className="flex h-[58px] w-full items-center justify-center rounded-[14px] bg-van text-[19px] font-bold text-white">Create job</button>
                </form>
              )}
            </section>
          );
        })}

        {survey.text && (
          <details className="rounded-[12px] bg-white px-3.5 py-3">
            <summary className="cursor-pointer font-bold text-van">What it said</summary>
            <p className="mt-2 text-[15px] leading-[1.45] whitespace-pre-wrap text-van-2">{survey.text}</p>
          </details>
        )}

        {survey.status === 'new' && (
          <form action={dismissSurveyAction.bind(null, survey.id)}>
            <button className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold">Not needed – remove it</button>
          </form>
        )}
      </div>
    </main>
  );
}
