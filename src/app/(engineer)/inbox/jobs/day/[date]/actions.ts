'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { systemClock } from '@/domain/time';
import { getProviders } from '@/providers';
import { fillDay, tidyOrder } from '@/server/round-day';
import { requireEngineer } from '@/server/session';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** SR3: re-order the visits not yet offered so the day has less driving. */
export async function tidyOrderAction(date: string) {
  if (!DATE.test(date)) redirect('/inbox/jobs');
  const eng = await requireEngineer();
  const db = await getDb();
  const r = await tidyOrder(db, getProviders(db), eng, date, systemClock);
  revalidatePath(`/inbox/jobs/day/${date}`);
  redirect(`/inbox/jobs/day/${date}?tidied=${r.savedMinutes}`);
}

/** SR3: offer the day to the customers Gary ticked (the SR2 offer text goes now). */
export async function fillDayAction(date: string, form: FormData) {
  if (!DATE.test(date)) redirect('/inbox/jobs');
  const eng = await requireEngineer();
  const db = await getDb();
  const ids = form.getAll('doc').map(String).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const placed = await fillDay(db, getProviders(db), eng, date, ids, systemClock);
  revalidatePath(`/inbox/jobs/day/${date}`);
  redirect(`/inbox/jobs/day/${date}?offered=${placed}`);
}
