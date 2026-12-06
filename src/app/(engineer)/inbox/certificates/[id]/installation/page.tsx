import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { anyUnsafe } from '@/domain/gsr';
import { getRecord } from '@/server/certificates';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { installationAction } from '../../actions';
import { Choice, PFN, YN, YNN, bigBtn, input } from '../../fields';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Installation checks' };

export default async function InstallationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const found = await getRecord(await getDb(), eng.id, id);
  if (!found || found.doc.status !== 'draft' || found.record.kind === 'service') notFound();
  const { record: r, doc } = found;
  const i = r.installation;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Installation checks" sub={doc.number} back={{ href: `/inbox/certificates/${id}`, label: doc.number }} />
      <form action={installationAction.bind(null, id)} className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <Choice name="tightness" label="Gas tightness test" value={i.tightness} options={PFN} />
        <Choice name="emergencyValveAccessible" label="Emergency control valve accessible?" value={i.emergencyValveAccessible} options={YN} />
        <Choice name="bonding" label="Protective equipotential bonding satisfactory?" value={i.bonding} options={YN} />
        <Choice name="pipeworkVisualOk" label="Pipework visual check OK?" value={i.pipeworkVisualOk} options={YN} />
        <Choice name="coAlarm" label="CO alarm fitted and tested?" value={i.coAlarm} options={YN} />
        <Choice name="smokeAlarm" label="Smoke / fire alarm fitted and working?" value={i.smokeAlarm} options={YNN} />
        {anyUnsafe(r) && <p className="rounded-[12px] bg-white p-4 font-semibold text-alarm">Something is marked unsafe, so a warning notice is likely needed.</p>}
        <Choice name="warningNoticeIssued" label="Warning notice issued?" value={r.warningNoticeIssued} options={YN} />
        <label className="block"><span className="font-semibold">Notes (printed on the record, optional)</span><textarea name="notes" defaultValue={r.notes ?? ''} rows={3} className={`${input} py-2`} /></label>
        <button className={`${bigBtn} bg-van text-white`}>Save</button>
      </form>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
