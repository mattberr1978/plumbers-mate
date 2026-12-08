'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { requireEngineer } from '@/server/session';
import { layoutOn } from '@/components/inbox/tabs';
import type { Engineer } from '@/db/schema';
import { GuestError, inviteGuest, postEngineerUpdate, removeGuest } from '@/server/guests';
import { InstallError } from '@/server/install';
import { photosFromForm } from '@/server/form-files';

/** Back to where the card is: the job page, or (N2 layout) its People on this job page. */
const back = (id: string, q: string, eng: Engineer) => `/inbox/${id}${layoutOn(eng) ? '/people' : ''}?${q}#trades`;
const failed = (e: unknown) => e instanceof GuestError || e instanceof InstallError;

/** L1: add another trade to this job and text them the link. */
export async function inviteGuestAction(enquiryId: string, form: FormData) {
  const eng = await requireEngineer();
  const db = await getDb();
  let q: string;
  try {
    const r = await inviteGuest(db, getProviders(db), eng, enquiryId, {
      name: String(form.get('name') ?? ''),
      trade: String(form.get('trade') ?? ''),
      phone: String(form.get('phone') ?? ''),
      note: String(form.get('note') ?? ''),
      photoKeys: form.getAll('photo').map(String),
      showAll: form.get('showAll') === 'on',
    }, systemClock);
    q = r.texted ? `guest=texted&who=${encodeURIComponent(r.guest.name)}` : `guest=${r.why}`;
  } catch (e) {
    if (!failed(e)) throw e;
    q = `guestError=${encodeURIComponent((e as Error).message)}`;
  }
  revalidatePath(`/inbox/${enquiryId}`);
  redirect(back(enquiryId, q, eng));
}

/** L1: take a trade off the job; their link stops working. */
export async function removeGuestAction(enquiryId: string, guestId: string) {
  const eng = await requireEngineer();
  await removeGuest(await getDb(), eng, guestId, systemClock);
  revalidatePath(`/inbox/${enquiryId}`);
  redirect(back(enquiryId, 'guest=removed', eng));
}

/** L1: Gary posts an update every trade on the job can see. */
export async function postTradesUpdateAction(enquiryId: string, form: FormData) {
  const eng = await requireEngineer();
  const db = await getDb();
  let q = 'guest=posted';
  try {
    await postEngineerUpdate(db, getProviders(db), eng, enquiryId, { text: String(form.get('text') ?? ''), photos: await photosFromForm(form) }, systemClock);
  } catch (e) {
    if (!failed(e)) throw e;
    q = `guestError=${encodeURIComponent((e as Error).message)}`;
  }
  revalidatePath(`/inbox/${enquiryId}`);
  redirect(back(enquiryId, q, eng));
}
