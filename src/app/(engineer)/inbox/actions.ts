'use server';

import { visitTicks, wantsText } from './[id]/book/booking-ui';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import type { Outcome } from '@/domain/types';
import type { BookingSlot } from '@/domain/booking';
import { cancelBooking } from '@/server/bookings';
import { bookWithCustomer, type BookWho } from '@/server/book-customer';
import { addressParts } from '@/domain/customer';
import { callBack, closeEnquiry, declineEnquiry, reopenEnquiry, snoozeEnquiry } from '@/server/inbox';
import { startDueJob } from '@/server/reminders';
import { scheduleReviewRequest } from '@/server/reviews';
import { requireEngineer } from '@/server/session';

const OUTCOMES: Outcome[] = ['won', 'lost', 'not_suitable'];

export async function doneAction(id: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  await closeEnquiry(db, eng.id, id);
  await scheduleReviewRequest(db, eng, id, systemClock);
  revalidatePath('/inbox');
  redirect(`/inbox/${id}?undo=done`);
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
  redirect(`/inbox/${id}`);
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

/** Book it (or Change): save the day and slot, text the customer, go back to the enquiry. */
/** Book it's Who? part: `who` is "use:<customer id>", "new" or "skip" (missing = skip: customers switched off). */
function bookWho(form: FormData): BookWho {
  const who = String(form.get('who') ?? 'skip');
  if (who.startsWith('use:')) return { kind: 'use', customerId: who.slice(4) };
  if (who !== 'new') return { kind: 'skip' };
  const s = (k: string) => String(form.get(k) ?? '').trim();
  return { kind: 'new', firstName: s('firstName'), surname: s('surname'), phone: s('phone'), address: addressParts(form, 'bill_') };
}

export async function bookAction(id: string, form: FormData) {
  const eng = await requireEngineer();
  const db = await getDb();
  const slot = String(form.get('slot') ?? '') as BookingSlot;
  // A date typed in "Later date" wins over the quick-pick tiles.
  const date = String(form.get('laterDate') || form.get('date') || '');
  const time = String(form.get('time') ?? '');
  try {
    await bookWithCustomer(db, getProviders(db), eng, id, { date, slot, time: time || null, extraPropertyIds: visitTicks(form) }, bookWho(form), systemClock, { text: wantsText(form) });
  } catch (e) {
    redirect(`/inbox/${id}/book?error=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath('/inbox');
  revalidatePath('/inbox/jobs');
  redirect(`/inbox/${id}?booked=1`);
}

export async function cancelBookingAction(id: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  await cancelBooking(db, getProviders(db), eng, id, systemClock);
  revalidatePath('/inbox');
  redirect(`/inbox/${id}`);
}

/** Due soon list: start a service job for this landlord's property, then go to it (where Book it lives). */
export async function bookInDueAction(documentId: string) {
  const eng = await requireEngineer();
  const id = await startDueJob(await getDb(), eng, documentId, systemClock);
  redirect(id ? `/inbox/${id}` : '/inbox/jobs');
}
