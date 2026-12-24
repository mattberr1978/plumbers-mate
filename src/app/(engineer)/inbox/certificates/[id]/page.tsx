import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { KIND_LABEL, dueDate, kindOf, longDate, recordProblems } from '@/domain/gsr';
import { getBusinessDetails } from '@/server/business';
import { getRecord } from '@/server/certificates';
import { noticesForRecord } from '@/server/notices';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { JobTag } from '@/components/inbox/day-job';
import { contractOf } from '@/server/certificates';
import { PLACES } from '../../back';
import { copyApplianceAction, removeApplianceAction } from '../actions';
import { startNoticeAction } from '../notice-actions';
import { bigBtn } from '../fields';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gas safety record' };
const card = 'block rounded-[12px] bg-white p-4';

export default async function RecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const [found, biz, notices] = await Promise.all([getRecord(db, eng.id, id), getBusinessDetails(db, eng.id), noticesForRecord(db, eng.id, id)]);
  if (!found) notFound();
  const { doc, record: r } = found;
  if (doc.status !== 'draft') redirect(`/inbox/documents/${doc.id}`); // sent records are only read, sent again, or corrected
  const kind = kindOf(r);
  const due = dueDate(r);
  const problems = recordProblems(r);
  const base = `/inbox/certificates/${doc.id}`;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={doc.number} sub={contractOf(doc) ? <span className="flex flex-wrap items-center gap-x-2"><span>{KIND_LABEL[kind]}</span><JobTag tag={contractOf(doc)!.name} testId="record-contract" />{contractOf(doc)!.ref && <span>Job {contractOf(doc)!.ref}</span>}</span> : KIND_LABEL[kind]} back={PLACES.records} />
      <div className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
        {!biz && <p className="rounded-[12px] bg-white p-4">Before you can send it, <Link href="/inbox/settings/business/start" className="font-bold underline">fill in your business details</Link>. They go at the top of the record.</p>}
        <Link href={`${base}/details`} className={card}>
          <b className="text-[17px]">1 · {kind === 'landlord' ? 'Landlord, property and date' : 'Customer, property and date'}</b>
          <span className="block text-dim">{r.landlordName || (kind === 'landlord' ? 'Landlord to add' : 'Customer to add')} · {r.propertyAddress || 'Property to add'} · {longDate(r.checkDate)}</span>
        </Link>
        <div className={card}>
          <b className="text-[17px]">2 · {kind === 'service' ? 'The boiler' : `Appliances (${r.appliances.length})`}</b>
          <ul data-testid="appliances-list" className="mt-2 space-y-2">
            {r.appliances.map((a, i) => (
              <li key={i} className="flex items-center justify-between gap-2">
                <Link href={`${base}/appliance/${i}`} className="min-h-12 flex-1 py-2 font-semibold underline">{a.location || 'Appliance'} · {a.type || '—'}{a.safeToUse === 'no' ? ' · UNSAFE' : ''}</Link>
                {kind !== 'service' && <form action={copyApplianceAction.bind(null, doc.id, i)}><button className="min-h-12 px-2 text-sm font-semibold underline" aria-label={`Copy appliance ${i + 1}`}>Copy</button></form>}
                <form action={removeApplianceAction.bind(null, doc.id, i)}><button className="min-h-12 px-2 text-sm font-semibold text-alarm underline" aria-label={`Remove appliance ${i + 1}`}>Remove</button></form>
              </li>
            ))}
          </ul>
          {(kind !== 'service' || r.appliances.length === 0) && <Link href={`${base}/appliance/new`} className={`${bigBtn} mt-2 border-2 border-van text-van`}>{kind === 'service' ? 'Add the boiler' : 'Add an appliance'}</Link>}
        </div>
        {kind !== 'service' && (
          <Link href={`${base}/installation`} className={card}>
            <b className="text-[17px]">3 · Installation checks</b>
            <span className="block text-dim">Gas tightness, valve, bonding, pipework, CO alarm, warning notice</span>
          </Link>
        )}
        <Link href={`${base}/sign`} className={card}>
          <b className="text-[17px]">{kind === 'service' ? 3 : 4} · Sign</b>
          <span className="block text-dim">{r.engineerSignature ? 'Signed ✓' : 'Not signed yet'}</span>
        </Link>
        {kind !== 'service' && r.warningNoticeIssued === null && r.appliances.some((a) => a.safeToUse === 'no') && (
          <p className="rounded-[12px] bg-white p-4 font-semibold text-alarm">An appliance is marked unsafe. Don’t forget the warning notice.</p>
        )}
        {(r.appliances.some((a) => a.safeToUse === 'no') || notices.length > 0) && (
          <div className={card} data-testid="warning-notices">
            <b className="text-[17px]">Gas warning notices</b>
            <ul className="mt-2 space-y-2">
              {notices.map(({ doc: nd, notice }) => (
                <li key={nd.id}><Link href={nd.status === 'draft' ? `/inbox/certificates/notice/${nd.id}` : `/inbox/documents/${nd.id}`} className="block min-h-12 py-2 font-semibold underline">{nd.number}{notice.classification ? ` · ${notice.classification}` : ''} · {nd.status === 'draft' ? 'Not finished' : 'Sent'}</Link></li>
              ))}
              {r.appliances.map((a, i) => a.safeToUse === 'no' && (
                <li key={i}><form action={startNoticeAction.bind(null, doc.id, i)}><button className={`${bigBtn} border-2 border-alarm text-alarm`}>Issue a warning notice for {a.location || `appliance ${i + 1}`}</button></form></li>
              ))}
            </ul>
          </div>
        )}
        {problems.length > 0 ? (
          <div className="rounded-[12px] bg-white p-4" data-testid="problems">
            <p className="font-bold">Still to do before you can send it</p>
            <ul className="mt-1 list-disc pl-5 text-dim">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        ) : (
          <>
            {due && <p className="rounded-[12px] bg-white p-4">{kind === 'service' ? 'Next service due by' : 'Next check due by'} <b>{longDate(due)}</b>.</p>}
            <Link href={`/inbox/documents/${doc.id}`} className={`${bigBtn} bg-van text-white`}>Looks good – send it</Link>
          </>
        )}
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
