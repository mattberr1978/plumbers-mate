'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { bookingRange } from '@/domain/booking';
import { movePencilled, removePencilled } from '@/server/rebook';
import { sendOnMyWay } from '@/server/onmyway';
import { getProviders } from '@/providers';
import { requireEngineer } from '@/server/session';
import { addressParts } from '@/domain/customer';
import type { BookingSlot } from '@/domain/booking';
import type { ContactWay, JobKind } from '@/domain/new-job';
import { createManualJob, type ManualJobInput } from '@/server/new-job';

/** B4: move a pencilled-in visit to another day (same time). */
export async function movePencilledAction(bookingId: string, form: FormData) {
  const eng = await requireEngineer();
  const date = String(form.get('date') ?? '');
  // N4: moved from the visit page → back to the visit; otherwise the Diary.
  const visit = String(form.get('back') ?? '') === 'visit';
  const back = visit ? `/inbox/visit/${bookingId}` : '/inbox/jobs';
  try {
    await movePencilled(await getDb(), eng, bookingId, date, systemClock);
  } catch (e) {
    redirect(`${back}?error=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath('/inbox/jobs');
  redirect(`${back}?moved=1`);
}

/** B4: take a pencilled-in visit out of the diary. From the visit page, back to that day. */
export async function removePencilledAction(bookingId: string, form?: FormData) {
  const eng = await requireEngineer();
  await removePencilled(await getDb(), eng, bookingId).catch(() => undefined);
  revalidatePath('/inbox/jobs');
  const day = String(form?.get('day') ?? '');
  redirect(/^\d{4}-\d{2}-\d{2}$/.test(day) ? `/inbox/jobs/day/${day}?removed=1` : '/inbox/jobs');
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

/** J2: "+ New job" – a job Gary got outside the app. Saved, then off to the job itself. */
export async function newJobAction(form: FormData) {
  const eng = await requireEngineer();
  const s = (k: string) => { const v = form.get(k); return typeof v === 'string' ? v.trim() : ''; };
  const back = (msg: string) => {
    const p = new URLSearchParams({ error: msg });
    if (s('customerId')) p.set('customer', s('customerId'));
    if (s('from')) p.set('from', s('from'));
    return redirect(`/inbox/jobs/new?${p}`);
  };
  const day = s('day');
  const date = s('pickDate') && (day === 'pick' || !day) ? s('pickDate') : day === 'pick' ? '' : day;
  let when: ManualJobInput['when'] = null;
  if (day !== 'later') {
    if (!date) back('Pick a day, or “Not booked yet”');
    if (!s('slot')) back('Pick a time');
    when = { date, slot: s('slot') as BookingSlot, time: s('slot') === 'exact' ? s('time') : null };
  }
  const customerId = s('customerId') || null;
  let id: string;
  try {
    const db = await getDb();
    const { enquiry } = await createManualJob(db, getProviders(db), eng, {
      customerId,
      newCustomer: customerId ? null : { firstName: s('firstName'), surname: s('surname'), phone: s('phone') },
      address: customerId ? null : addressParts(form, 'bill_'),
      where: customerId ? s('where') : form.get('same') ? 'same' : 'new',
      jobAddress: addressParts(form, 'job_'),
      kind: s('kind') as JobKind,
      when,
      contact: (s('contact') || null) as ContactWay | null,
      notes: s('notes'),
      textThem: form.get('textThem') === 'yes',
    }, systemClock);
    id = enquiry.id;
  } catch (e) {
    return back((e as Error).message);
  }
  revalidatePath('/inbox');
  revalidatePath('/inbox/jobs');
  redirect(`/inbox/${id}?booked=1`);
}

/** Diary → "Another day": any date Gary can book (today up to six months ahead) → that day's Add a job page. */
export async function bookAnotherDayAction(form: FormData) {
  await requireEngineer();
  const date = String(form.get('date') ?? '');
  const { first, last } = bookingRange(systemClock.now());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < first || date > last) redirect(`/inbox/jobs?error=${encodeURIComponent('Pick a day from today up to six months ahead')}`);
  redirect(`/inbox/jobs/day/${date}/add`);
}
