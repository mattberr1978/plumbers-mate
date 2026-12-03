import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getDocument } from '@/server/documents';
import { isFeatureOn } from '@/server/features';
import { invoiceContent } from '@/server/invoices';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { updateInvoiceAction } from '../../actions';
import { LineRows } from '../../lines-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Change invoice' };

export default async function EditInvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'invoices') || !isFeatureOn(eng, 'paperwork')) notFound();
  const d = await getDocument(await getDb(), eng.id, id);
  if (!d || d.type !== 'invoice') notFound();
  if (d.status !== 'draft') redirect(`/inbox/documents/${id}`);
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={`Change ${d.number}`} sub={d.customerName} back={{ href: `/inbox/documents/${id}`, label: 'Invoice' }} />
      <form action={updateInvoiceAction.bind(null, id)} className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <LineRows lines={invoiceContent(d).lines} blanks={2} />
        <button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Save changes</button>
      </form>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
