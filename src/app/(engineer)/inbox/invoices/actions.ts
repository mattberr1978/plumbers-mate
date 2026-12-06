'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { parseMoney } from '@/domain/invoices';
import { systemClock } from '@/domain/time';
import { CustomerError } from '@/server/customers';
import { InvoiceError, createInvoice, markPaid, markUnpaid, reissueInvoice, sendInvoiceReminder, saveInvoiceSettings, updateInvoiceDraft } from '@/server/invoices';
import { getDocument } from '@/server/documents';
import { getProviders } from '@/providers';
import { requireEngineer } from '@/server/session';

const text = (f: FormData, k: string) => (typeof f.get(k) === 'string' ? (f.get(k) as string).trim() : '');
const fail = (path: string, error: string) => redirect(`${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(error)}`);

/** Rows d0/q0/p0, d1/q1/p1 … A row counts when it has a quantity or a description. */
function readLines(f: FormData) {
  const lines = [];
  for (let i = 0; i < 30 && f.has(`d${i}`); i++) {
    const description = text(f, `d${i}`), q = text(f, `q${i}`), p = text(f, `p${i}`);
    if (!q && !(description && p && !f.has(`quick${i}`))) continue;
    const unitPence = p === '' ? 0 : parseMoney(p);
    if (unitPence === null) throw new InvoiceError(`“${description || 'A line'}” has a price that doesn’t look right`);
    const quantity = q === '' ? 1 : Number(q);
    if (!Number.isFinite(quantity)) throw new InvoiceError(`“${description}” has a quantity that doesn’t look right`);
    lines.push({ description, quantity, unitPence });
  }
  return lines;
}

export async function createInvoiceAction(customerId: string, form: FormData) {
  const eng = await requireEngineer();
  const back = `/inbox/invoices/new?customer=${customerId}`;
  let id: string;
  try {
    // “Job address is the same as the customer's address” is on unless Gary unticks it.
    const elsewhere = form.has('addressChoice') && form.get('sameAddress') !== 'on';
    // A typed address wins over the property picked in the list.
    const jobAddress = elsewhere ? text(form, 'jobAddress') : '';
    const picked = text(form, 'propertyId');
    const propertyId = elsewhere && !jobAddress && picked && picked !== 'other' ? picked : null;
    if (elsewhere && !propertyId && !jobAddress) throw new InvoiceError('Type the job address, or tick “same as the customer’s address”');
    id = (await createInvoice(await getDb(), eng, { customerId, propertyId, jobAddress: jobAddress || null, lines: readLines(form) }, systemClock)).id;
  } catch (e) {
    if (e instanceof InvoiceError || e instanceof CustomerError) return fail(back, e.message);
    throw e;
  }
  redirect(`/inbox/documents/${id}`);
}

export async function updateInvoiceAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  try { await updateInvoiceDraft(await getDb(), eng, id, readLines(form)); }
  catch (e) { if (e instanceof InvoiceError) return fail(`/inbox/invoices/${id}/edit`, e.message); throw e; }
  revalidatePath(`/inbox/documents/${id}`);
  redirect(`/inbox/documents/${id}`);
}

export async function markPaidAction(id: string) {
  const eng = await requireEngineer();
  const was = (await getDocument(await getDb(), eng.id, id))?.status === 'draft' ? 'draft' : 'sent';
  try { await markPaid(await getDb(), eng, id, systemClock); }
  catch (e) { if (e instanceof InvoiceError) return fail(`/inbox/documents/${id}`, e.message); throw e; }
  revalidatePath(`/inbox/documents/${id}`);
  revalidatePath('/inbox/invoices');
  redirect(`/inbox/documents/${id}?paid=1&was=${was}`);
}

/** Undo for Mark paid. */
export async function undoPaidAction(id: string, was: 'draft' | 'sent') {
  const eng = await requireEngineer();
  await markUnpaid(await getDb(), eng, id, was === 'draft' ? 'draft' : 'sent');
  revalidatePath(`/inbox/documents/${id}`);
  revalidatePath('/inbox/invoices');
  redirect(`/inbox/documents/${id}`);
}

export async function remindAction(id: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  let res;
  try { res = await sendInvoiceReminder(db, getProviders(db), eng, id, systemClock); }
  catch (e) { if (e instanceof InvoiceError) return fail(`/inbox/documents/${id}`, e.message); throw e; }
  revalidatePath(`/inbox/documents/${id}`);
  redirect(`/inbox/documents/${id}?${res.ok ? 'reminded=1' : `error=${encodeURIComponent(res.error ?? 'It didn’t send')}`}`);
}

export async function reissueAction(id: string) {
  const eng = await requireEngineer();
  let nid: string;
  try { nid = (await reissueInvoice(await getDb(), eng, id, systemClock)).id; }
  catch (e) { if (e instanceof InvoiceError) return fail(`/inbox/documents/${id}`, e.message); throw e; }
  redirect(`/inbox/invoices/${nid}/edit`);
}

export async function saveInvoiceSettingsAction(form: FormData) {
  const eng = await requireEngineer();
  try {
    const start = text(form, 'startNumber');
    const prefix = form.has('prefix') ? text(form, 'prefix') : undefined;
    const quickItems = [];
    for (let i = 0; i < 12; i++) {
      const description = text(form, `d${i}`);
      if (!description) continue;
      const p = text(form, `p${i}`);
      const pricePence = p === '' ? 0 : parseMoney(p);
      if (pricePence === null) throw new InvoiceError(`“${description}” has a price that doesn’t look right`);
      quickItems.push({ description, pricePence });
    }
    await saveInvoiceSettings(await getDb(), eng.id, { startNumber: start ? Number(start) : undefined, prefix, quickItems, autoReminder: form.get('autoReminder') === 'on', reminderText: text(form, 'reminderText') });
  } catch (e) { if (e instanceof InvoiceError) return fail('/inbox/invoices/settings', e.message); throw e; }
  redirect('/inbox/invoices/settings?saved=1');
}
