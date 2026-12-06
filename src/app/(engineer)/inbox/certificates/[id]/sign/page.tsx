import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getRecord } from '@/server/certificates';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { signAction } from '../../actions';
import { POSITION_LABEL, kindOf } from '@/domain/gsr';
import { Choice, Text, bigBtn } from '../../fields';
import { SignaturePad } from './signature-pad';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign' };

export default async function SignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const found = await getRecord(await getDb(), eng.id, id);
  if (!found || found.doc.status !== 'draft') notFound();
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Sign" sub={found.doc.number} back={{ href: `/inbox/certificates/${id}`, label: found.doc.number }} />
      <form action={signAction.bind(null, id)} className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <p className="text-dim">By signing you confirm the gas safety checks were done on the appliances and flues listed.{found.record.engineerSignature ? ' You’ve signed already – signing again replaces it.' : ''}</p>
        <SignaturePad name="engineer" label="Your signature" />
        <SignaturePad name="customer" label="Customer’s signature (optional)" />
        {kindOf(found.record) !== 'service' && (
          <>
            <Text name="receivedByName" label="Received by – their name (optional)" value={found.record.receivedByName ?? ''} autoComplete="off" />
            <Choice name="receivedByPosition" label="They are the…" value={found.record.receivedByPosition} options={Object.entries(POSITION_LABEL)} twoColumns />
          </>
        )}
        <button className={`${bigBtn} bg-van text-white`}>Save signatures</button>
      </form>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
