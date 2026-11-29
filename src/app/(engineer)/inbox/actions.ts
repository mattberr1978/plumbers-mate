'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import type { Outcome } from '@/domain/types';
import { callBack, closeEnquiry, declineEnquiry, reopenEnquiry, snoozeEnquiry } from '@/server/inbox';
import { scheduleReviewRequest } from '@/server/reviews';
import { requireEngineer } from '@/server/session';

const OUTCOMES: Outcome[] = ['won', 'lost', 'not_suitable'];

export async function doneAction(id: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  await closeEnquiry(db, eng.id, id);
  await scheduleReviewRequest(db, eng, id, systemClock);
  revalidatePath('/inbox');
  redirect(`/inbox/${id}`);
}

/** Optional, after Done: did they get the job? */
export async function outcomeAction(id: string, outcome: Outcome) {
  if (!OUTCOMES.includes(outcome)) return;
  const eng = await requireEngineer();
  await closeEnquiry(await getDb(), eng.id, id, outcome);
  revalidatePath(`/inbox/${id}`);
}

export async function declineAction(id: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  await declineEnquiry(db, getProviders(db), eng, id);
  revalidatePath('/inbox');
  redirect('/inbox');
}

export async function snoozeAction(id: string) {
  const eng = await requireEngineer();
  await snoozeEnquiry(await getDb(), eng.id, id, systemClock);
  revalidatePath('/inbox');
  redirect('/inbox');
}

export async function reopenAction(id: string) {
  const eng = await requireEngineer();
  await reopenEnquiry(await getDb(), eng.id, id);
  revalidatePath(`/inbox/${id}`);
}

export async function callBackAction(id: string): Promise<{ ok: boolean; message: string }> {
  const eng = await requireEngineer();
  const db = await getDb();
  try {
    await callBack(db, getProviders(db), eng, id);
    return { ok: true, message: 'Answer your phone – we’ll put you through.' };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
