'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { GuestError, guestSetTaskDone, postGuestUpdate } from '@/server/guests';
import { InstallError } from '@/server/install';
import { photosFromForm } from '@/server/form-files';

export interface GuestState { ok: boolean; done?: boolean; error?: string }

/** L1: the guest posts an update and/or marks their part done. No account: the link is the credential. */
export async function postGuestUpdateAction(token: string, _prev: GuestState, form: FormData): Promise<GuestState> {
  const db = await getDb();
  const done = form.get('done') === '1';
  try {
    await postGuestUpdate(db, getProviders(db), token, { text: String(form.get('text') ?? ''), photos: await photosFromForm(form), done }, systemClock);
  } catch (e) {
    if (e instanceof GuestError || e instanceof InstallError) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath(`/g/${token}`);
  return { ok: true, done };
}

/** L4: the guest ticks one of their own tasks. */
export async function guestTaskAction(token: string, taskId: string, done: boolean): Promise<void> {
  await guestSetTaskDone(await getDb(), token, taskId, done, systemClock);
  revalidatePath(`/g/${token}`);
}
