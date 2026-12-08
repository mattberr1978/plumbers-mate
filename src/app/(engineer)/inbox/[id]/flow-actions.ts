'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { getProviders } from '@/providers';
import { systemClock } from '@/domain/time';
import { requireEngineer } from '@/server/session';
import { sendOnMyWay } from '@/server/onmyway';

/** N2: On my way from the job page – same text as on the Jobs tab, then back to the job. */
export async function jobOnMyWayAction(enquiryId: string, bookingId: string) {
  const eng = await requireEngineer();
  const db = await getDb();
  let q = 'omw=sent';
  try {
    const r = await sendOnMyWay(db, getProviders(db), eng, bookingId, systemClock);
    if (!r.sent) q = `omwError=${encodeURIComponent(r.reason)}`;
  } catch (e) {
    q = `omwError=${encodeURIComponent((e as Error).message)}`;
  }
  revalidatePath(`/inbox/${enquiryId}`);
  redirect(`/inbox/${enquiryId}?${q}`);
}
