import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { DOCUMENT_TYPES, type DocumentType } from '@/domain/documents';
import { londonDate, systemClock } from '@/domain/time';
import { getDocument, shareUrl } from '@/server/documents';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import Link from 'next/link';
import { Group, StaticRow } from '@/components/ui/grouped';
import { lineTotal } from '@/domain/invoices';
import { formatMoney, isOverdue, longDate } from '@/domain/invoices';
import { friendlyDay, paidTick, paidWin } from '@/domain/friendly';
import { UndoBar } from '@/components/inbox/undo-bar';
import { invoiceContent, listInvoices } from '@/server/invoices';
import { markPaidAction, undoPaidAction, reissueAction, remindAction } from '../../invoices/actions';
import { correctAction } from '../../certificates/actions';
import { noticesForRecord } from '@/server/notices';
import { invoiceLinkFor } from '@/server/certificates';
import { gsrFromContent, kindOf } from '@/domain/gsr';
import { formatPhone } from '@/domain/customer';
import { revokeAction, sendAction, shareDoneAction, voidAction } from '../actions';
import { ShareButton } from '@/components/inbox/share-button';
import { shareFileName, shareText } from '@/domain/share';
import { dueDate as dueIn } from '@/domain/invoices';
import { dueDate as recordDue } from '@/domain/gsr';
import { getBusinessDetails } from '@/server/business';
import { pencilledFor } from '@/server/rebook';
import { docBack } from '../../back';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Document' };

const btn = 'flex min-h-14 w-full items-center justify-center rounded-[12px] text-[17px] font-bold';

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string; error?: string; paid?: string; was?: string; reminded?: string; tenant?: string; from?: string }> }) {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'paperwork')) notFound();
  const { id } = await params;
  const { sent, error, paid, was, reminded, tenant: tenantSent, from } = await searchParams;
  const d = await getDocument(await getDb(), eng.id, id);
  if (!d) notFound();
  const void_ = d.status === 'void';
  const hasBusiness = !!(await getBusinessDetails(await getDb(), eng.id));
  const notices = d.type === 'gas_safety_record' && isFeatureOn(eng, 'certificates') ? await noticesForRecord(await getDb(), eng.id, d.id) : [];
  const isInvoice = d.type === 'invoice' && isFeatureOn(eng, 'invoices');
  const inv = isInvoice ? invoiceContent(d) : null;
  const isRecord = (d.type === 'gas_safety_record' || d.type === 'service_record') && isFeatureOn(eng, 'certificates');
  const gsr = isRecord ? gsrFromContent(d.content) : null;
  const nextVisit = isRecord && !void_ ? await pencilledFor(await getDb(), eng, d.id) : null;
  const tenant = gsr && kindOf(gsr) === 'landlord' && gsr.tenantPhone ? { name: gsr.tenantName ?? '', phone: gsr.tenantPhone } : null;
  const canShare = !void_ && isFeatureOn(eng, 'shareDocs') && (d.type !== 'invoice' || isInvoice);
  let share: { title: string; text: string; fileName: string } | null = null;
  if (canShare) {
    const biz = await getBusinessDetails(await getDb(), eng.id);
    const name = biz?.tradingName ?? eng.businessName;
    const m = shareText({
      type: d.type, number: d.number, tradingName: name, firstName: eng.branding.ownerFirstName ?? '',
      address: gsr ? gsr.propertyAddress : d.propertyAddress, totalPence: inv?.totalPence,
      dueDate: inv ? (d.status === 'draft' ? dueIn(systemClock.now(), biz?.paymentTermsDays ?? 14) : inv.dueDate) : undefined,
      nextDue: gsr ? recordDue(gsr) : null,
      bank: biz && (biz.sortCode || biz.accountNumber) ? { accountName: biz.accountName || biz.companyName || biz.tradingName, sortCode: biz.sortCode, accountNumber: biz.accountNumber } : null,
    });
    share = { ...m, fileName: shareFileName(d.number, name) };
  }
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={d.number} sub={`${DOCUMENT_TYPES[d.type as DocumentType]?.label ?? d.type} · ${d.customerName}`} back={docBack(d.type, from, { invoices: isFeatureOn(eng, 'invoices'), certificates: isFeatureOn(eng, 'certificates') })} />
      <div className="space-y-3 px-4 pt-4">
        {d.sharedAt && <p role="status" data-testid="shared-note" className="rounded-[12px] bg-white p-4 font-semibold text-van">Shared {new Date(`${londonDate(d.sharedAt)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} ✓</p>}
        {sent && <p role="status" className="rounded-[12px] bg-white p-4 font-semibold text-van">Sent by {sent === 'email' ? 'email' : 'text'} ✓</p>}
        {paid && inv && d.status === 'paid' && (
          <>
            <p role="status" data-testid="paid-win" className="rounded-[12px] bg-white p-4 font-semibold text-van">{paidWin(inv.totalPence, (await listInvoices(await getDb(), eng.id, systemClock)).owedPence)}</p>
            <UndoBar message="Marked as paid ✓" undo={undoPaidAction.bind(null, d.id, was === 'draft' ? 'draft' : 'sent')} />
          </>
        )}
        {tenantSent && <p role="status" className="rounded-[12px] bg-white p-4 font-semibold text-van">Tenant’s copy sent by text ✓</p>}
        {reminded && <p role="status" className="rounded-[12px] bg-white p-4 font-semibold text-van">Reminder sent by text ✓</p>}
        {error && <p role="alert" className="rounded-[12px] bg-white p-4 font-semibold text-alarm">{error}</p>}
        {void_ && <p className="rounded-[12px] bg-white p-4 font-semibold text-alarm">This document is cancelled. It’s kept for your records.</p>}
        {nextVisit && (
          <Link href="/inbox/jobs" data-testid="next-visit" className={`block rounded-[12px] border-2 p-4 ${nextVisit.status === 'pencilled' ? 'border-dashed border-steel bg-enamel' : 'border-transparent bg-white'}`}>
            <b>{nextVisit.status === 'pencilled' ? 'Next service pencilled in' : 'Next service booked'}:</b> {nextVisit.text}
            <span className="block text-sm text-dim">{nextVisit.status === 'pencilled' ? 'The customer is asked to confirm by text nearer the time. Move or remove it on Jobs.' : 'The customer confirmed by text.'}</span>
          </Link>
        )}
        {inv && (
          <div data-testid="invoice-summary">
            <Group title="Lines" footer={inv.jobAddress ? `Job address: ${inv.jobAddress}` : undefined}>
              {inv.lines.map((l, i) => <StaticRow key={i} title={l.description || 'Item'} sub={`${l.quantity} × ${formatMoney(l.unitPence)}`} value={<b className="text-[17px] text-van">{formatMoney(lineTotal(l))}</b>} />)}
            </Group>
            <Group footer={inv.vat ? `VAT is 20% of ${formatMoney(inv.netPence)}, so ${formatMoney(inv.vatPence)} on top.` : undefined}>
              {inv.vat && <StaticRow title="Before VAT" value={formatMoney(inv.netPence)} />}
              {inv.vat && <StaticRow title="VAT" value={formatMoney(inv.vatPence)} />}
              <StaticRow title="Total" value={<b className="font-cond text-[34px] leading-none text-van">{formatMoney(inv.totalPence)}</b>} />
              <StaticRow title={d.status === 'paid' ? 'Paid' : d.status === 'draft' ? 'Not sent yet' : 'Due'} tone={d.status === 'paid' ? 'go' : 'normal'}
                value={d.status === 'paid' ? <span className="font-semibold text-go" data-testid="paid-tick">{paidTick(inv.paidAt)}</span> : friendlyDay(inv.dueDate)} />
            </Group>
          </div>
        )}
        {!hasBusiness && <p role="status" className="rounded-[12px] border-2 border-ochre bg-white p-4 text-[15px]"><b className="block">Add your business details</b>Your company name, address{d.type === 'invoice' ? ' and bank details' : ' and Gas Safe licence'} aren’t on this yet. <Link href="/inbox/settings/business/start" className="font-bold underline">Add them</Link> – they’ll print on every document.</p>}
        <a href={`/inbox/documents/${d.id}/pdf`} className={`${btn} bg-white text-van`}>Open the PDF</a>
        {inv && d.status === 'draft' && <Link href={`/inbox/invoices/${d.id}/edit`} className={`${btn} bg-white text-van`}>Change the lines</Link>}
        {inv && d.status === 'sent' && isOverdue(inv.dueDate, systemClock.now()) && (
          <div>
            <form action={remindAction.bind(null, d.id)}><button className={`${btn} bg-van text-white`}>Send a reminder</button></form>
            {inv.remindedAt && <p className="mt-1 text-sm text-dim">Last reminder: {longDate(inv.remindedAt)}</p>}
          </div>
        )}
        {inv && (d.status === 'draft' || d.status === 'sent') && <form action={markPaidAction.bind(null, d.id)}><button className={`${btn} bg-white text-van`}>Mark paid</button></form>}
        {(d.type === 'gas_safety_record' || d.type === 'service_record') && d.status === 'draft' && <a href={`/inbox/certificates/${d.id}`} className={`${btn} bg-white text-van`}>Back to filling it in</a>}
        {(d.type === 'gas_safety_record' || d.type === 'service_record') && d.status === 'sent' && isFeatureOn(eng, 'certificates') && (
          <form action={correctAction.bind(null, d.id)}><button className={`${btn} bg-white text-van`}>Correct it (makes a new version)</button></form>
        )}
        {d.type === 'warning_notice' && d.status === 'draft' && <a href={`/inbox/certificates/notice/${d.id}`} className={`${btn} bg-white text-van`}>Back to filling it in</a>}
        {notices.length > 0 && (
          <div className="rounded-[12px] bg-white p-4" data-testid="linked-notices">
            <p className="font-semibold">Gas warning notices for this record</p>
            <ul className="mt-1">{notices.map(({ doc: nd, notice }) => <li key={nd.id}><a href={`/inbox/documents/${nd.id}`} className="block min-h-12 py-2 font-semibold underline">{nd.number}{notice.classification ? ` · ${notice.classification}` : ''}</a></li>)}</ul>
          </div>
        )}
        {!void_ && (
          <form className="space-y-3">
            {tenant && (
              <label className="flex min-h-12 items-center gap-3 rounded-[12px] bg-white px-4 py-2" data-testid="tenant-copy">
                <input type="checkbox" name="tenant" value="yes" defaultChecked={d.status === 'draft'} className="size-6 accent-van" />
                <span><b className="block">Text the tenant a copy too</b><span className="text-sm text-dim">{tenant.name ? `${tenant.name} · ` : ''}{formatPhone(tenant.phone)} – tenants must have a copy within 28 days</span></span>
              </label>
            )}
            <button formAction={sendAction.bind(null, d.id, 'sms')} className={`${btn} bg-van text-white`}>{d.status === 'sent' ? 'Text it again' : 'Text it to the customer'}</button>
            {getProviders(await getDb()).email.available !== false && <button formAction={sendAction.bind(null, d.id, 'email')} className={`${btn} bg-white text-van`}>{d.status === 'sent' ? 'Email it again' : 'Email it to the customer'}</button>}
          </form>
        )}
        {share && <ShareButton id={d.id} fileName={share.fileName} title={share.title} text={share.text} email={d.customerEmail} done={shareDoneAction} />}
        {isRecord && d.status === 'sent' && isFeatureOn(eng, 'invoices') && <Link href={invoiceLinkFor(d)} className={`${btn} bg-white text-van`}>Turn into invoice</Link>}
        {d.shareToken && (
          <div className="rounded-[12px] bg-white p-4">
            <p className="font-semibold">Customer’s private link</p>
            <p className="break-all text-sm text-dim" data-testid="share-link">{shareUrl(d.shareToken)}</p>
            <form action={revokeAction.bind(null, d.id)} className="mt-2"><button className="min-h-12 font-semibold underline">Stop this link working</button></form>
          </div>
        )}
        {inv && (d.status === 'sent' || d.status === 'paid') && <form action={reissueAction.bind(null, d.id)}><button className="min-h-12 w-full font-semibold underline">Sent by mistake? Cancel it and make a new one</button></form>}
        {!void_ && (
          <form action={voidAction.bind(null, d.id)}><button className="min-h-12 w-full font-semibold text-alarm underline">Cancel this {isInvoice ? 'invoice' : 'document'}</button></form>
        )}
      </div>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
