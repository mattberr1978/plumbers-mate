import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { getDb } from '@/db/client';
import { KIND_LABEL, type RecordKind } from '@/domain/gsr';
import { getEnquiry } from '@/server/enquiries';
import { customerForEnquiry, listProperties } from '@/server/customers';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, layoutOn } from '@/components/inbox/tabs';
import { startAction } from '../../certificates/actions';
import { startNoticeAction } from '../../certificates/notice-actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Start the paperwork' };

const tile = 'flex min-h-[64px] w-full items-center justify-between gap-3 rounded-[12px] bg-white px-4 py-3 text-left text-[17px] font-bold';

function Tile({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return <><span><span className="block">{children}</span>{sub && <span className="block text-[14.5px] font-normal text-dim">{sub}</span>}</span><ChevronRight aria-hidden className="size-5 shrink-0 text-dim" /></>;
}

/**
 * N2: "Start the paperwork" from a job – Gas safety record · Service record · Warning notice · Just an invoice.
 * No customer saved yet: Save as customer comes first (filled in from the enquiry), then carries on to the record.
 */
export default async function JobPaperworkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const eng = await requireEngineer();
  const certs = isFeatureOn(eng, 'certificates');
  const invoices = isFeatureOn(eng, 'invoices');
  if (!layoutOn(eng) || !isFeatureOn(eng, 'paperwork') || (!certs && !invoices)) notFound();
  const db = await getDb();
  const e = await getEnquiry(db, eng.id, id);
  if (!e) notFound();
  const who = e.customerName ?? 'Enquiry';
  const c = await customerForEnquiry(db, eng.id, e.id);
  const props = c ? await listProperties(db, eng.id, c.id) : [];
  const p = props.length === 1 ? props[0] : null;
  const gasKind: RecordKind = p && (p.rented || c?.kind === 'landlord' || c?.kind === 'agent') ? 'landlord' : 'homeowner';

  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-16">
      <AppHeader title="Start the paperwork" sub={c ? c.name : who} back={{ href: `/inbox/${e.id}`, label: who }} />
      <div className="space-y-3 px-[18px] pt-4" data-testid="paperwork-chooser">
        {!c ? (
          <>
            <p className="text-[15.5px] text-van-2">Save {e.customerName ?? 'them'} as a customer first – it’s filled in from the enquiry – then you carry straight on to the record.</p>
            {certs && <Link href={`/inbox/customers/new?enquiry=${e.id}&then=record`} className="flex min-h-14 items-center justify-center rounded-[14px] bg-van text-[18px] font-bold text-white">Save as customer, then the record</Link>}
            {invoices && <Link href={`/inbox/customers/new?enquiry=${e.id}&then=invoice`} className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel bg-white font-bold">Save as customer, then just an invoice</Link>}
          </>
        ) : (
          <>
            {certs && (p ? (
              <>
                <form action={startAction.bind(null, c.id, p.id, gasKind)}><button className={tile}><Tile sub={KIND_LABEL[gasKind]}>Gas safety record</Tile></button></form>
                <form action={startAction.bind(null, c.id, p.id, 'service')}><button className={tile}><Tile sub={KIND_LABEL.service}>Service record</Tile></button></form>
              </>
            ) : (
              <>
                <Link href={`/inbox/certificates/new?customer=${c.id}`} className={tile}><Tile sub="Pick the property next">Gas safety record</Tile></Link>
                <Link href={`/inbox/certificates/new?customer=${c.id}`} className={tile}><Tile sub="Pick the property next">Service record</Tile></Link>
              </>
            ))}
            {certs && <form action={startNoticeAction.bind(null, null, null)}><button className={tile}><Tile sub="Immediately Dangerous or At Risk">Warning notice</Tile></button></form>}
            {invoices && <Link href={`/inbox/invoices/new?customer=${c.id}`} className={tile}><Tile>Just an invoice</Tile></Link>}
          </>
        )}
      </div>
    </main>
  );
}
