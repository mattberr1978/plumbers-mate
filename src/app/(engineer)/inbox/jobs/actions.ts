'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { movePencilled, removePencilled } from '@/server/rebook';
import { sendOnMyWay } from '@/server/onmyway';
import { getProviders } from '@/providers';
import { requireEngineer } from '@/server/session';

/** B4: move a pencilled-in visit to another day (same time). */
export async function movePencilledAction(bookingId: string, form: FormData) {
  const eng = await requireEngineer();
  const date = String(form.get('date') ?? '');
  try {
    await movePencilled(await getDb(), eng, bookingId, date, systemClock);
  } catch (e) {
    redirect(`/inbox/jobs?error=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath('/inbox/jobs');
  redirect('/inbox/jobs?moved=1');
}

/** B4: take a pencilled-in visit out of the diary. */
export async function removePencilledAction(bookingId: string) {
  const eng = await requireEngineer();
  await removePencilled(await getDb(), eng, bookingId).catch(() => undefined);
  revalidatePath('/inbox/jobs');
  redirect('/inbox/jobs');
}

/** C4: text the customer that Gary is on his way. */
export async function onMyWayAction(bookingId: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  let error: string | null = null;
  try {
    const r = await sendOnMyWay(db, getProviders(db), eng, bookingId, systemClock);
    if (!r.sent) error = r.reason;
  } catch (e) {
    error = (e as Error).message;
  }
  revalidatePath('/inbox/jobs');
  redirect(error ? `/inbox/jobs?error=${encodeURIComponent(error)}` : '/inbox/jobs');
}
