'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { getProviders } from '@/providers';
import { createSampleDocument, markShared, revokeLink, sendDocument, voidDocument } from '@/server/documents';
import { requireEngineer } from '@/server/session';
import { sendTenantCopy } from '@/server/certificates';
import { pencilInNextVisit } from '@/server/rebook';

export async function sampleAction() {
  const eng = await requireEngineer();
  const d = await createSampleDocument(await getDb(), eng, systemClock);
  redirect(`/inbox/documents/${d.id}`);
}

export async function sendAction(id: string, via: 'sms' | 'email', form?: FormData) {
  const eng = await requireEngineer();
  const db = await getDb();
  const p = getProviders(db);
  const res = await sendDocument(db, p, eng, id, via, systemClock);
  // B4: a finished record that has gone to the customer pencils in next year's visit (does nothing when switched off).
  if (res.ok) await pencilInNextVisit(db, eng, id, systemClock).catch((e) => console.error('Pencilling in the next visit failed:', (e as Error).message));
  let q = res.ok ? `sent=${via}` : `error=${encodeURIComponent(res.error ?? 'It didn’t send')}`;
  // "Text the tenant a copy too" (landlord records): only once the record itself has gone.
  if (res.ok && form?.get('tenant') === 'yes') {
    const t = await sendTenantCopy(db, p, eng, id);
    q += t.ok ? '&tenant=1' : `&error=${encodeURIComponent(t.error ?? 'The tenant’s copy didn’t send')}`;
  }
  revalidatePath(`/inbox/documents/${id}`);
  redirect(`/inbox/documents/${id}?${q}`);
}

export async function revokeAction(id: string) {
  const eng = await requireEngineer();
  await revokeLink(await getDb(), eng, id);
  revalidatePath(`/inbox/documents/${id}`);
}

export async function voidAction(id: string) {
  const eng = await requireEngineer();
  await voidDocument(await getDb(), eng, id, systemClock);
  revalidatePath(`/inbox/documents/${id}`);
}

/** D2: called by the Share button after the phone's share sheet (or the email fallback) was used. */
export async function shareDoneAction(id: string): Promise<{ ok: boolean; url?: string; error?: string }> {
  const eng = await requireEngineer();
  const res = await markShared(await getDb(), eng, id, systemClock);
  revalidatePath(`/inbox/documents/${id}`);
  return res.ok ? { ok: true, url: res.url } : { ok: false, error: res.error };
}
