'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { getProviders } from '@/providers';
import { createSampleDocument, revokeLink, sendDocument, voidDocument } from '@/server/documents';
import { requireEngineer } from '@/server/session';

export async function sampleAction() {
  const eng = await requireEngineer();
  const d = await createSampleDocument(await getDb(), eng, systemClock);
  redirect(`/inbox/documents/${d.id}`);
}

export async function sendAction(id: string, via: 'sms' | 'email') {
  const eng = await requireEngineer();
  const db = await getDb();
  const res = await sendDocument(db, getProviders(db), eng, id, via, systemClock);
  revalidatePath(`/inbox/documents/${id}`);
  redirect(`/inbox/documents/${id}?${res.ok ? `sent=${via}` : `error=${encodeURIComponent(res.error ?? 'It didn’t send')}`}`);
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
