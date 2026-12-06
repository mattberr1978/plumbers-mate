import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { ACTIONS, CLASSIFICATIONS, noticeProblems } from '@/domain/warning';
import { getBusinessDetails } from '@/server/business';
import { getNotice } from '@/server/notices';
import { getDocument } from '@/server/documents';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { PLACES } from '../../../back';
import { saveNoticeAction } from '../../notice-actions';
import { Choice, Text, YN, bigBtn, input } from '../../fields';
import { SignaturePad } from '../../[id]/sign/signature-pad';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gas warning notice' };

export default async function NoticePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const [{ id }, { error, saved }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const [found, biz] = await Promise.all([getNotice(db, eng.id, id), getBusinessDetails(db, eng.id)]);
  if (!found) notFound();
  const { doc, notice: n } = found;
  if (doc.status !== 'draft') redirect(`/inbox/documents/${doc.id}`);
  const problems = noticeProblems(n);
  const record = n.recordId ? await getDocument(db, eng.id, n.recordId) : null;
  const back = record ? { href: `/inbox/certificates/${record.id}`, label: record.number } : PLACES.records;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={doc.number} sub="Gas warning notice" back={back} />
      <form action={saveNoticeAction.bind(null, id)} className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        {!biz && <p className="rounded-[12px] bg-white p-4">Before you can send it, fill in your business details in Settings. They go at the top of the notice.</p>}
        {saved && problems.length > 0 && (
          <div className="rounded-[12px] bg-white p-4" data-testid="problems">
            <p className="font-bold">Saved. Still to do before you can send it</p>
            <ul className="mt-1 list-disc pl-5 text-dim">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        )}
        <fieldset className="space-y-1">
          <legend className="font-semibold">How dangerous is it?</legend>
          <div className="flex flex-col gap-2">
            {(Object.entries(CLASSIFICATIONS) as [string, string][]).map(([v, text]) => (
              <label key={v}>
                <input type="radio" name="classification" value={v} defaultChecked={n.classification === v} className="peer sr-only" />
                <span className="flex min-h-14 cursor-pointer items-center justify-center rounded-[12px] border-2 border-steel bg-white px-2 text-center font-bold peer-checked:border-alarm peer-checked:bg-alarm peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2">{text}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Text name="customerName" label="Customer name" value={n.customerName} />
        <Text name="phone" label="Their mobile" type="tel" value={doc.customerPhone ?? ''} />
        <Text name="email" label="Their email (optional)" type="email" value={doc.customerEmail ?? ''} />
        <Text name="propertyAddress" label="Property address" value={n.propertyAddress} />
        <Text name="date" label="Date" type="date" value={n.date} />
        <Text name="location" label="Where is it? (e.g. Kitchen)" value={n.location} />
        <Text name="appliance" label="Appliance or pipework (e.g. Boiler, Gas fire)" value={n.appliance} />
        <label className="block"><span className="font-semibold">What is wrong</span><textarea name="whatsWrong" defaultValue={n.whatsWrong} rows={4} className={`${input} py-2`} /></label>
        <Choice name="action" label="What did you do?" value={n.action} options={Object.entries(ACTIONS) as [string, string][]} />
        <Choice name="permissionRefused" label="Did the customer refuse permission to make it safe?" value={n.permissionRefused === null ? null : n.permissionRefused ? 'yes' : 'no'} options={YN} />
        <label className="flex min-h-12 items-center gap-3 rounded-[12px] bg-white p-3 font-semibold">
          <input type="checkbox" name="riddor" defaultChecked={n.riddor} className="size-6" />
          <span>Gas escape or carbon monoxide – reportable under RIDDOR (Immediately Dangerous only)</span>
        </label>
        <SignaturePad name="engineer" label="Your signature" />
        <SignaturePad name="customer" label="Customer’s signature (optional)" />
        {n.engineerSignature && <p className="text-dim">You’ve signed already – signing again replaces it.</p>}
        <button className={`${bigBtn} bg-van text-white`}>Save</button>
      </form>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
