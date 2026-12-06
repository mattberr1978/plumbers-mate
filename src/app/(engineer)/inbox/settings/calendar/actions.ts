'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { resetCalendarSecret } from '@/server/calendar';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';

export async function resetCalendarAction() {
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'calendarFeed')) return;
  await resetCalendarSecret(await getDb(), eng.id);
  revalidatePath('/inbox/settings/calendar');
}
