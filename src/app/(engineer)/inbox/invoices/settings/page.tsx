import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { isFeatureOn } from '@/server/features';
import { quickItems } from '@/server/invoices';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs, moreHub } from '@/components/inbox/tabs';
import { saveInvoiceSettingsAction } from '../actions';
import { DEFAULT_TEMPLATES } from '@/server/templates';
import { highestNumber } from '@/domain/documents';
import { DEFAULT_INVOICE_PREFIX } from '@/domain/invoices';
import { withTenant } from '@/db/client';
import { documents } from '@/db/schema';
import { eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Invoice numbers and prices' };
const input = 'min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base mt-1';

export default async function InvoiceSettingsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { error, saved } = await searchParams;
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'invoices') || !isFeatureOn(eng, 'paperwork')) notFound();
  const db = await getDb();
  const used = await withTenant(db, eng.id, (tx) => tx.select({ n: documents.number }).from(documents).where(eq(documents.type, 'invoice')));
  const next = Math.max(highestNumber(used.map((u) => u.n)) + 1, eng.settings.invoice?.startNumber ?? 0);
  const items = await quickItems(eng);
  const prefix = eng.settings.invoice?.prefix ?? DEFAULT_INVOICE_PREFIX;
  const rows = [...items, ...Array.from({ length: 2 }, () => ({ description: '', pricePence: 0 }))];
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title="Invoice numbers and prices" sub="Set once, used on every invoice" back={moreHub(eng)} />
      <form action={saveInvoiceSettingsAction} className="space-y-4 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        {saved && <p role="status" className="font-semibold text-van">Saved ✓</p>}
        <div className="space-y-3 rounded-[12px] bg-white p-4">
          <p className="font-semibold">Your next invoice is <span data-testid="next-invoice-number">{prefix}-{String(next).padStart(4, '0')}</span></p>
          <label className="block"><span className="font-semibold">Invoice number prefix</span>
            <span className="block text-sm text-dim">The letters before the number, like INV or your initials. Letters and numbers only.</span>
            <input name="prefix" autoCapitalize="characters" defaultValue={prefix} maxLength={10} className={input} />
          </label>
          <label className="block"><span className="font-semibold">Next invoice number</span>
            <span className="block text-sm text-dim">To carry on from GasApp, put the next number you’d use there.</span>
            <input name="startNumber" inputMode="numeric" defaultValue={eng.settings.invoice?.startNumber ?? ''} placeholder={String(next)} className={input} />
          </label>
        </div>
        <div className="space-y-3 rounded-[12px] bg-white p-4">
          <h2 className="font-cond text-[22px] font-semibold">Chasing unpaid invoices</h2>
          <label className="block"><span className="font-semibold">Reminder text</span>
            <span className="block text-sm text-dim">Sent when you tap “Send a reminder” on an overdue invoice. Keep {'{number}'}, {'{amount}'}, {'{due}'} and {'{link}'} where you want them filled in.</span>
            <textarea name="reminderText" rows={4} defaultValue={eng.settings.templates?.invoiceReminder ?? DEFAULT_TEMPLATES.invoiceReminder} className={`${input} py-2`} />
          </label>
          <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="autoReminder" defaultChecked={!!eng.settings.invoice?.autoReminder} className="size-6" /><span className="font-semibold">Send one reminder by text for me, 7 days after it’s due</span></label>
        </div>
        <h2 className="font-cond text-[22px] font-semibold">Your usual items</h2>
        {isFeatureOn(eng, 'travelPrices') && <p className="text-dim">Leave a price blank to type it on each invoice – you’ll see what you charged last time.</p>}
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_7rem] gap-3 rounded-[12px] bg-white p-3">
            <label className="block"><span className="text-sm font-semibold">Item</span><input name={`d${i}`} defaultValue={r.description} className={input} /></label>
            <label className="block"><span className="text-sm font-semibold">Price (£)</span><input name={`p${i}`} inputMode="decimal" defaultValue={r.pricePence ? (r.pricePence / 100).toFixed(2) : ''} className={input} /></label>
          </div>
        ))}
        <button className="min-h-14 w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Save</button>
      </form>
      <AppTabs eng={eng} active="more" />
    </main>
  );
}
